import { Router } from 'express';
import { z } from 'zod';
import { idParamSchema, sanitizeText } from '@lost-found/shared';
import type { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import type { DataStore } from '../repositories/interfaces';

const updateProfileSchema = z
  .object({
    displayName: z
      .string()
      .transform(sanitizeText)
      .pipe(z.string().min(2).max(80)),
  })
  .strict();

export function createAuthNotificationsRouter(deps: {
  store: DataStore;
  requireAuth: ReturnType<typeof import('../middleware/auth').createAuthMiddleware>['requireAuth'];
}) {
  const router = Router();
  const { store, requireAuth } = deps;

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  router.patch('/auth/me', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = updateProfileSchema.parse(req.body);
      const updated = await store.upsertUser({
        ...req.user!,
        displayName: parsed.displayName,
        updatedAt: new Date().toISOString(),
      });
      res.json({ user: updated });
    } catch (err) {
      next(err);
    }
  });

  router.get('/notifications', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const notifications = await store.listNotificationsForUser(req.user!.uid, 50);
      const unreadCount = notifications.filter((n) => !n.read).length;
      res.json({ notifications, unreadCount });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/notifications/:id/read',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const id = idParamSchema.parse(req.params.id);
        const ok = await store.markNotificationRead(req.user!.uid, id);
        if (!ok) {
          throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
        }
        res.json({ success: true });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/notifications/read-all',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const count = await store.markAllNotificationsRead(req.user!.uid);
        res.json({ markedRead: count });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
