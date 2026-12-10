import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

export interface AppConfig {
  nodeEnv: string;
  port: number;
  allowedOrigins: string[];
  geminiApiKey: string;
  geminiModel: string;
  firebaseProjectId: string;
  firebaseStorageBucket: string;
  firebaseServiceAccountJson: string;
  viteFirebaseApiKey?: string;
  viteFirebaseAuthDomain?: string;
  viteFirebaseProjectId: string;
  viteFirebaseStorageBucket: string;
  viteFirebaseMessagingSenderId?: string;
  viteFirebaseAppId?: string;
  adminEmails: Set<string>;
  matchMinScore: number;
}

export function isPlaceholderEnv(value?: string | null): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  return (
    !trimmed ||
    trimmed.startsWith('your_') ||
    trimmed.includes('your-firebase-project-id')
  );
}

export interface ConfigDiagnostics {
  firebaseEnvConsistent: boolean;
  hasBackendCredentials: boolean;
  geminiConfigured: boolean;
  warnings: string[];
}

export function validateConfiguration(config: AppConfig): ConfigDiagnostics {
  const warnings: string[] = [];

  if (isPlaceholderEnv(config.geminiApiKey)) {
    warnings.push('GEMINI_API_KEY is missing or still a placeholder.');
  }

  const hasBackendProject = !isPlaceholderEnv(config.firebaseProjectId);
  const hasFrontendProject = !isPlaceholderEnv(config.viteFirebaseProjectId);
  if (!hasBackendProject) {
    warnings.push('FIREBASE_PROJECT_ID is missing or still a placeholder.');
  }
  if (isPlaceholderEnv(config.firebaseStorageBucket)) {
    warnings.push('FIREBASE_STORAGE_BUCKET is missing or still a placeholder.');
  }
  if (isPlaceholderEnv(config.viteFirebaseApiKey)) {
    warnings.push('VITE_FIREBASE_API_KEY is missing or still a placeholder.');
  }
  if (isPlaceholderEnv(config.viteFirebaseAuthDomain)) {
    warnings.push('VITE_FIREBASE_AUTH_DOMAIN is missing or still a placeholder.');
  }
  if (!hasFrontendProject) {
    warnings.push('VITE_FIREBASE_PROJECT_ID is missing or still a placeholder.');
  }
  if (isPlaceholderEnv(config.viteFirebaseStorageBucket)) {
    warnings.push('VITE_FIREBASE_STORAGE_BUCKET is missing or still a placeholder.');
  }
  if (isPlaceholderEnv(config.viteFirebaseMessagingSenderId)) {
    warnings.push(
      'VITE_FIREBASE_MESSAGING_SENDER_ID is missing or still a placeholder.'
    );
  }
  if (isPlaceholderEnv(config.viteFirebaseAppId)) {
    warnings.push('VITE_FIREBASE_APP_ID is missing or still a placeholder.');
  }

  let firebaseEnvConsistent = true;
  if (
    hasBackendProject &&
    hasFrontendProject &&
    config.firebaseProjectId.trim() !== config.viteFirebaseProjectId.trim()
  ) {
    firebaseEnvConsistent = false;
    warnings.push(
      'VITE_FIREBASE_PROJECT_ID does not match FIREBASE_PROJECT_ID.'
    );
  }

  if (
    !isPlaceholderEnv(config.firebaseStorageBucket) &&
    !isPlaceholderEnv(config.viteFirebaseStorageBucket) &&
    config.firebaseStorageBucket.trim() !== config.viteFirebaseStorageBucket.trim()
  ) {
    firebaseEnvConsistent = false;
    warnings.push(
      'VITE_FIREBASE_STORAGE_BUCKET does not match FIREBASE_STORAGE_BUCKET.'
    );
  }

  const gacPath = (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();
  const hasGacFile = Boolean(gacPath && fs.existsSync(path.resolve(gacPath)));
  const hasServiceJson = !isPlaceholderEnv(config.firebaseServiceAccountJson);
  const isCloudRun = Boolean(process.env.K_SERVICE);
  const hasBackendCredentials = hasServiceJson || hasGacFile || isCloudRun;

  if (gacPath && !hasGacFile) {
    warnings.push('GOOGLE_APPLICATION_CREDENTIALS path does not exist on disk.');
  } else if (!hasBackendCredentials) {
    warnings.push(
      'No Firebase Admin credentials configured (GOOGLE_APPLICATION_CREDENTIALS, FIREBASE_SERVICE_ACCOUNT_JSON, or Cloud Run ADC).'
    );
  }

  return {
    firebaseEnvConsistent,
    hasBackendCredentials,
    geminiConfigured: !isPlaceholderEnv(config.geminiApiKey),
    warnings,
  };
}

export function loadConfig(): AppConfig {
  const port = Number.parseInt(process.env.PORT || '8080', 10);
  const rawOrigins =
    process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://localhost:8080';
  const allowedOrigins = rawOrigins
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const adminEmails = new Set(
    (process.env.ADMIN_EMAILS || '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean)
  );

  const matchMinScore = Math.max(
    0,
    Math.min(100, Number.parseInt(process.env.MATCH_MIN_SCORE || '35', 10) || 35)
  );

  return {
    nodeEnv: process.env.NODE_ENV || 'development',
    port: Number.isFinite(port) && port > 0 ? port : 8080,
    allowedOrigins,
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    firebaseProjectId: process.env.FIREBASE_PROJECT_ID || '',
    firebaseStorageBucket: process.env.FIREBASE_STORAGE_BUCKET || '',
    firebaseServiceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '',
    viteFirebaseApiKey: process.env.VITE_FIREBASE_API_KEY || '',
    viteFirebaseAuthDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN || '',
    viteFirebaseProjectId: process.env.VITE_FIREBASE_PROJECT_ID || '',
    viteFirebaseStorageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET || '',
    viteFirebaseMessagingSenderId:
      process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
    viteFirebaseAppId: process.env.VITE_FIREBASE_APP_ID || '',
    adminEmails,
    matchMinScore,
  };
}
