import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ImageValidationError } from '../utils/sanitizer';
import { AppError, errorHandler } from './errorHandler';

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null as unknown,
    status: vi.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn((payload: unknown) => {
      res.body = payload;
      return res;
    }),
  };
  return res;
}

describe('Centralized Error Handler', () => {
  const req = { method: 'POST', path: '/api/items' } as Request;
  const next = vi.fn() as NextFunction;

  it('formats AppError, ZodError, ImageValidationError, and MulterError cleanly', () => {
    const res1 = createMockRes();
    errorHandler(
      new AppError(403, 'FORBIDDEN', 'Denied'),
      req,
      res1 as unknown as Response,
      next
    );
    expect(res1.statusCode).toBe(403);
    expect(res1.body).toEqual({ error: { code: 'FORBIDDEN', message: 'Denied' } });

    const parsed = z.object({ count: z.number().min(5) }).safeParse({ count: 1 });
    const res2 = createMockRes();
    if (!parsed.success) {
      errorHandler(parsed.error, req, res2 as unknown as Response, next);
    }
    expect(res2.statusCode).toBe(400);
    expect((res2.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');

    const res3 = createMockRes();
    errorHandler(
      new ImageValidationError('Bad signature'),
      req,
      res3 as unknown as Response,
      next
    );
    expect(res3.statusCode).toBe(400);
    expect((res3.body as { error: { code: string } }).error.code).toBe('INVALID_IMAGE');

    const res4 = createMockRes();
    errorHandler(
      new multer.MulterError('LIMIT_FILE_SIZE'),
      req,
      res4 as unknown as Response,
      next
    );
    expect(res4.statusCode).toBe(413);
  });

  it('masks internal errors and never leaks stack traces or secrets', () => {
    const res = createMockRes();
    errorHandler(
      new Error('DB connection string secret=AIzaSuperSecret'),
      req,
      res as unknown as Response,
      next
    );
    expect(res.statusCode).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('AIzaSuperSecret');
    expect(res.body).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred while processing your request.',
      },
    });
  });
});
