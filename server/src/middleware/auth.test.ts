import { describe, expect, it, vi } from 'vitest';
import type { Auth } from 'firebase-admin/auth';
import type { Response } from 'express';
import { loadConfig } from '../config/env';
import { InMemoryDataStore } from '../test/inMemoryStore';
import {
  FirebaseTokenVerifier,
  createAuthMiddleware,
  type AuthenticatedRequest,
  type TokenVerifier,
} from './auth';
import { AppError } from './errorHandler';

function mockResponse() {
  return {} as Response;
}

describe('Auth & Authorization Middleware', () => {
  const baseConfig = {
    ...loadConfig(),
    adminEmails: new Set(['boss@example.com']),
  };

  it('rejects missing, malformed, and invalid Bearer tokens with 401', async () => {
    const store = new InMemoryDataStore();
    const verifier: TokenVerifier = {
      isConfigured: () => true,
      verifyIdToken: vi.fn().mockRejectedValue(new Error('bad jwt')),
    };

    const { requireAuth } = createAuthMiddleware(verifier, store, baseConfig);

    for (const authHeader of [undefined, 'Basic abc', 'Bearer ', 'Bearer bad-token']) {
      const req = { headers: { authorization: authHeader } } as AuthenticatedRequest;
      const next = vi.fn();
      await requireAuth(req, mockResponse(), next);
      expect(next).toHaveBeenCalledTimes(1);
      const err = next.mock.calls[0][0];
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).statusCode).toBe(401);
    }
  });

  it('syncs new users with user role and grants admin only via server ADMIN_EMAILS', async () => {
    const store = new InMemoryDataStore();
    const verifier: TokenVerifier = {
      isConfigured: () => true,
      verifyIdToken: vi.fn(async (token: string) => {
        if (token === 'admin-jwt') {
          return { uid: 'u-admin', email: 'boss@example.com', name: 'Boss' };
        }
        return { uid: 'u-regular', email: 'regular@example.com', name: 'Regular' };
      }),
    };

    const { requireAuth, requireAdmin } = createAuthMiddleware(
      verifier,
      store,
      baseConfig
    );

    const userReq = {
      headers: { authorization: 'Bearer user-jwt' },
    } as AuthenticatedRequest;
    const nextUser = vi.fn();
    await requireAuth(userReq, mockResponse(), nextUser);
    expect(nextUser).toHaveBeenCalledWith();
    expect(userReq.user?.role).toBe('user');

    const adminCheckFail = vi.fn();
    requireAdmin(userReq, mockResponse(), adminCheckFail);
    expect((adminCheckFail.mock.calls[0][0] as AppError).statusCode).toBe(403);

    const adminReq = {
      headers: { authorization: 'Bearer admin-jwt' },
    } as AuthenticatedRequest;
    const nextAdmin = vi.fn();
    await requireAuth(adminReq, mockResponse(), nextAdmin);
    expect(adminReq.user?.role).toBe('admin');

    const adminCheckPass = vi.fn();
    requireAdmin(adminReq, mockResponse(), adminCheckPass);
    expect(adminCheckPass).toHaveBeenCalledWith();
  });

  it('optionalAuth ignores invalid tokens and attaches valid users', async () => {
    const store = new InMemoryDataStore();
    const verifier: TokenVerifier = {
      isConfigured: () => true,
      verifyIdToken: vi.fn(async (token: string) => {
        if (token === 'good') return { uid: 'u1', email: 'u1@example.com' };
        throw new Error('expired');
      }),
    };

    const { optionalAuth } = createAuthMiddleware(verifier, store, baseConfig);

    const anonReq = { headers: {} } as AuthenticatedRequest;
    const next1 = vi.fn();
    await optionalAuth(anonReq, mockResponse(), next1);
    expect(anonReq.user).toBeUndefined();
    expect(next1).toHaveBeenCalledWith();

    const expiredReq = {
      headers: { authorization: 'Bearer expired-jwt' },
    } as AuthenticatedRequest;
    const nextExpired = vi.fn();
    await optionalAuth(expiredReq, mockResponse(), nextExpired);
    expect(expiredReq.user).toBeUndefined();
    expect(nextExpired).toHaveBeenCalledWith();

    const authedReq = {
      headers: { authorization: 'Bearer good' },
    } as AuthenticatedRequest;
    const next2 = vi.fn();
    await optionalAuth(authedReq, mockResponse(), next2);
    expect(authedReq.user?.uid).toBe('u1');
    expect(next2).toHaveBeenCalledWith();
  });

  it('FirebaseTokenVerifier enforces configured auth, email presence, and checkRevoked', async () => {
    const unconfigured = new FirebaseTokenVerifier(null);
    expect(unconfigured.isConfigured()).toBe(false);
    await expect(unconfigured.verifyIdToken('any')).rejects.toMatchObject({
      statusCode: 503,
      code: 'AUTH_UNAVAILABLE',
    });

    const verifyIdToken = vi
      .fn()
      .mockResolvedValueOnce({ uid: 'u-no-email' })
      .mockResolvedValueOnce({
        uid: 'u-verified',
        email: 'Alice@Example.com',
        name: 'Alice',
      });
    const verifier = new FirebaseTokenVerifier({ verifyIdToken } as unknown as Auth);
    expect(verifier.isConfigured()).toBe(true);

    await expect(verifier.verifyIdToken('no-email')).rejects.toMatchObject({
      statusCode: 401,
      code: 'EMAIL_REQUIRED',
    });

    const decoded = await verifier.verifyIdToken('good-token');
    expect(decoded).toEqual({
      uid: 'u-verified',
      email: 'alice@example.com',
      name: 'Alice',
    });
    expect(verifyIdToken).toHaveBeenCalledWith('good-token', true);
  });
});
