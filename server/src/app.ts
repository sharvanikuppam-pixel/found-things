import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Express } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { loadConfig, validateConfiguration, type AppConfig } from './config/env';
import { initializeFirebase } from './config/firebase';
import {
  FirebaseTokenVerifier,
  createAuthMiddleware,
  type TokenVerifier,
} from './middleware/auth';
import { AppError, errorHandler } from './middleware/errorHandler';
import { FirestoreDataStore } from './repositories/firestoreStore';
import type { DataStore } from './repositories/interfaces';
import { createAdminRouter } from './routes/adminRouter';
import { createAuthNotificationsRouter } from './routes/authNotificationsRouter';
import { createItemsRouter } from './routes/itemsRouter';
import { createMatchesClaimsRouter } from './routes/matchesClaimsRouter';
import { GeminiAiAnalyzer, type AiAnalyzer } from './services/geminiService';
import { PlatformService } from './services/platformService';
import {
  FirebaseImageStorageService,
  type ImageStorageService,
} from './services/storageService';
import { logger } from './utils/logger';

export interface AppDependencies {
  config: AppConfig;
  store: DataStore;
  verifier: TokenVerifier;
  ai: AiAnalyzer;
  storage: ImageStorageService;
  disableRateLimit?: boolean;
}

export function createApp(overrides: Partial<AppDependencies> = {}): Express {
  const config = overrides.config ?? loadConfig();
  const firebase =
    !overrides.store || !overrides.verifier || !overrides.storage
      ? initializeFirebase(config)
      : null;

  const store = overrides.store ?? new FirestoreDataStore(firebase?.db ?? null);
  const verifier =
    overrides.verifier ?? new FirebaseTokenVerifier(firebase?.auth ?? null);
  const ai = overrides.ai ?? new GeminiAiAnalyzer(config);
  const storage =
    overrides.storage ??
    new FirebaseImageStorageService(
      firebase?.storage ?? null,
      config.firebaseStorageBucket
    );

  const platform = new PlatformService({ config, store, ai, storage });
  const { requireAuth, optionalAuth, requireAdmin } = createAuthMiddleware(
    verifier,
    store,
    config
  );

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: [
            "'self'",
            'data:',
            'blob:',
            'https://firebasestorage.googleapis.com',
            'https://storage.googleapis.com',
          ],
          connectSrc: [
            "'self'",
            'https://identitytoolkit.googleapis.com',
            'https://securetoken.googleapis.com',
            'https://firestore.googleapis.com',
            'https://firebasestorage.googleapis.com',
          ],
        },
      },
      crossOriginEmbedderPolicy: false,
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (config.allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new AppError(403, 'CORS_BLOCKED', 'Origin not allowed by CORS policy.'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  app.use(express.json({ limit: '1mb' }));

  app.use((req, res, next) => {
    const requestId = crypto.randomUUID();
    const start = Date.now();
    res.setHeader('X-Request-Id', requestId);
    res.on('finish', () => {
      if (req.path.startsWith('/api') || req.path === '/health') {
        logger.info('HTTP request completed', {
          requestId,
          method: req.method,
          path: req.path,
          statusCode: res.statusCode,
          durationMs: Date.now() - start,
        });
      }
    });
    next();
  });

  const noopLimiter: express.RequestHandler = (_req, _res, next) => next();
  const skipRateLimit = Boolean(overrides.disableRateLimit);

  const apiLimiter = skipRateLimit
    ? noopLimiter
    : rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 200,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          error: {
            code: 'RATE_LIMITED',
            message: 'Too many requests. Please wait a moment and try again.',
          },
        },
      });

  const uploadLimiter = skipRateLimit
    ? noopLimiter
    : rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 30,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          error: {
            code: 'UPLOAD_RATE_LIMITED',
            message: 'Upload and AI analysis rate limit exceeded. Please try again shortly.',
          },
        },
      });

  const claimLimiter = skipRateLimit
    ? noopLimiter
    : rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 20,
        standardHeaders: false,
        legacyHeaders: false,
        message: {
          error: {
            code: 'CLAIM_RATE_LIMITED',
            message: 'Too many verification attempts. Please try again later.',
          },
        },
      });

  // Cloud Run Health Check & Safe Non-Secret Diagnostics
  const buildHealthPayload = () => {
    const firebaseConfigured = store.isConfigured() && verifier.isConfigured();
    const configCheck = validateConfiguration(config);

    return {
      status: 'ok',
      service: 'lost-and-found-detective',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      integrations: {
        firestore: store.isConfigured(),
        auth: verifier.isConfigured(),
        geminiAi: ai.isConfigured(),
        storage: storage.isConfigured(),
      },
      diagnostics: {
        firestore: store.isConfigured()
          ? 'Ready'
          : !configCheck.hasBackendCredentials
            ? 'Missing Firebase Admin credentials (ADC / service account)'
            : 'FIREBASE_PROJECT_ID is missing or placeholder',
        auth: verifier.isConfigured()
          ? 'Ready'
          : 'Firebase Auth Admin verifier unconfigured',
        storage: storage.isConfigured()
          ? 'Ready'
          : 'Firebase Storage bucket or Admin credentials unconfigured',
        geminiAi: ai.isConfigured()
          ? `Ready (${config.geminiModel})`
          : 'GEMINI_API_KEY missing or placeholder',
        firebaseEnvConsistent: configCheck.firebaseEnvConsistent,
        configWarnings: configCheck.warnings,
        overallReady:
          firebaseConfigured && ai.isConfigured() && configCheck.firebaseEnvConsistent,
      },
    };
  };

  app.get('/health', (_req, res) => {
    res.status(200).json(buildHealthPayload());
  });

  app.get('/health/ready', (_req, res) => {
    const payload = buildHealthPayload();
    res.status(payload.diagnostics.overallReady ? 200 : 503).json(payload);
  });

  app.use('/api', apiLimiter);

  app.get('/api/stats/public', async (_req, res, next) => {
    try {
      if (!store.isConfigured()) {
        res.status(503).json({
          error: {
            code: 'DATABASE_UNCONFIGURED',
            message: 'Firestore database is not configured.',
          },
        });
        return;
      }
      const stats = await platform.getPublicStats();
      res.json({ stats });
    } catch (err) {
      next(err);
    }
  });

  // Require configured store for API data endpoints
  app.use('/api', (req, _res, next) => {
    if (req.path === '/stats/public') {
      next();
      return;
    }
    if (!store.isConfigured()) {
      next(
        new AppError(
          503,
          'DATABASE_UNCONFIGURED',
          'Firestore database is not configured on the server.'
        )
      );
      return;
    }
    next();
  });

  app.use('/api', createAuthNotificationsRouter({ store, requireAuth }));
  app.use(
    '/api',
    createItemsRouter({
      store,
      platform,
      ai,
      requireAuth,
      optionalAuth,
      uploadLimiter,
    })
  );
  app.use(
    '/api',
    createMatchesClaimsRouter({
      store,
      platform,
      requireAuth,
      claimLimiter,
    })
  );
  app.use(
    '/api',
    createAdminRouter({
      store,
      platform,
      storage,
      ai,
      requireAuth,
      requireAdmin,
    })
  );

  app.use('/api/*', (_req, _res, next) => {
    next(new AppError(404, 'NOT_FOUND', 'API endpoint not found.'));
  });

  // Serve Vite production build in single-service Cloud Run deployment
  const clientDistPath = path.resolve(__dirname, '../../client/dist');
  const fallbackClientDist = path.resolve(process.cwd(), 'client/dist');
  const staticRoot = fs.existsSync(clientDistPath)
    ? clientDistPath
    : fs.existsSync(fallbackClientDist)
      ? fallbackClientDist
      : null;

  if (staticRoot && config.nodeEnv === 'production') {
    app.use(
      express.static(staticRoot, {
        maxAge: '1d',
        index: false,
      })
    );

    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path === '/health') {
        next();
        return;
      }
      res.sendFile(path.join(staticRoot, 'index.html'));
    });
  }

  app.use(errorHandler);

  return app;
}
