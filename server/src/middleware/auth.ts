import type { NextFunction, Request, Response } from 'express';
import type { Auth } from 'firebase-admin/auth';
import type { UserProfile } from '@lost-found/shared';
import type { DataStore } from '../repositories/interfaces';
import type { AppConfig } from '../config/env';
import { AppError } from './errorHandler';

export interface DecodedTokenUser {
  uid: string;
  email: string;
  name?: string;
}

export interface TokenVerifier {
  isConfigured(): boolean;
  verifyIdToken(token: string): Promise<DecodedTokenUser>;
}

export class FirebaseTokenVerifier implements TokenVerifier {
  constructor(private readonly auth: Auth | null) {}

  isConfigured(): boolean {
    return Boolean(this.auth);
  }

  async verifyIdToken(token: string): Promise<DecodedTokenUser> {
    if (!this.auth) {
      throw new AppError(
        503,
        'AUTH_UNAVAILABLE',
        'Authentication service is not configured on the server.'
      );
    }
    const decoded = await this.auth.verifyIdToken(token, true);
    if (!decoded.email) {
      throw new AppError(
        401,
        'EMAIL_REQUIRED',
        'Verified account email is required.'
      );
    }
    return {
      uid: decoded.uid,
      email: decoded.email.toLowerCase(),
      name: typeof decoded.name === 'string' ? decoded.name : undefined,
    };
  }
}

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
}

async function resolveOrSyncUser(
  decoded: DecodedTokenUser,
  store: DataStore,
  config: AppConfig
): Promise<UserProfile> {
  const existing = await store.getUser(decoded.uid);
  const now = new Date().toISOString();
  const isBootstrapAdmin = config.adminEmails.has(decoded.email.toLowerCase());

  if (existing) {
    const resolvedRole = isBootstrapAdmin ? 'admin' : existing.role;
    if (resolvedRole !== existing.role) {
      const updated: UserProfile = {
        ...existing,
        role: resolvedRole,
        updatedAt: now,
      };
      return store.upsertUser(updated);
    }
    return existing;
  }

  const created: UserProfile = {
    uid: decoded.uid,
    email: decoded.email.toLowerCase(),
    displayName: decoded.name || decoded.email.split('@')[0] || 'User',
    role: isBootstrapAdmin ? 'admin' : 'user',
    createdAt: now,
    updatedAt: now,
  };
  return store.upsertUser(created);
}

export function createAuthMiddleware(
  verifier: TokenVerifier,
  store: DataStore,
  config: AppConfig
) {
  const requireAuth = async (
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw new AppError(
          401,
          'UNAUTHORIZED',
          'Missing or invalid Authorization Bearer token.'
        );
      }

      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is empty.');
      }

      let decoded: DecodedTokenUser;
      try {
        decoded = await verifier.verifyIdToken(token);
      } catch (err) {
        if (err instanceof AppError) throw err;
        throw new AppError(
          401,
          'INVALID_TOKEN',
          'Invalid or expired authentication token.'
        );
      }

      req.user = await resolveOrSyncUser(decoded, store, config);
      next();
    } catch (err) {
      next(err);
    }
  };

  const optionalAuth = async (
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      next();
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      next();
      return;
    }

    try {
      const decoded = await verifier.verifyIdToken(token);
      req.user = await resolveOrSyncUser(decoded, store, config);
    } catch {
      // Ignore invalid optional tokens on public endpoints
    }
    next();
  };

  const requireAdmin = (
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): void => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
      return;
    }
    if (req.user.role !== 'admin') {
      next(
        new AppError(
          403,
          'FORBIDDEN',
          'Administrator privileges are required for this action.'
        )
      );
      return;
    }
    next();
  };

  return { requireAuth, optionalAuth, requireAdmin };
}
