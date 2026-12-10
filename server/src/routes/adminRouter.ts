import crypto from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  adminClaimQuerySchema,
  idParamSchema,
  reviewClaimSchema,
  updateItemStatusSchema,
} from '@lost-found/shared';
import type { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import type { DataStore } from '../repositories/interfaces';
import type { AiAnalyzer } from '../services/geminiService';
import type { PlatformService } from '../services/platformService';
import type { ImageStorageService } from '../services/storageService';
import { toPublicItem, toSanitizedClaim } from '../utils/sanitizer';

export function createAdminRouter(deps: {
  store: DataStore;
  platform: PlatformService;
  storage: ImageStorageService;
  ai: AiAnalyzer;
  requireAuth: RequestHandler;
  requireAdmin: RequestHandler;
}) {
  const router = Router();
  const { store, platform, storage, ai, requireAuth, requireAdmin } = deps;

  router.use('/admin', requireAuth, requireAdmin);

  router.get('/admin/diagnostics', (_req, res) => {
    const cacheStats =
      'getCacheStats' in ai && typeof ai.getCacheStats === 'function'
        ? (ai.getCacheStats as () => { size: number; maxSize: number; ttlMs: number })()
        : null;
    res.json({
      integrations: {
        firestore: store.isConfigured(),
        storage: storage.isConfigured(),
        geminiAi: ai.isConfigured(),
      },
      aiCache: cacheStats,
    });
  });

  router.get('/admin/analytics', async (_req, res, next) => {
    try {
      const analytics = await platform.getAdminAnalytics();
      res.json({ analytics });
    } catch (err) {
      next(err);
    }
  });

  const adminItemsQuerySchema = z.object({
    limit: z.coerce.number().int().min(1).max(500).default(100),
  });

  router.get('/admin/items', async (req, res, next) => {
    try {
      const query = adminItemsQuerySchema.parse(req.query);
      const items = await store.listItems({ limit: query.limit });
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/items/:id', async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = idParamSchema.parse(req.params.id);
      const parsed = updateItemStatusSchema.parse(req.body);
      const existing = await store.getItem(id);
      if (!existing) {
        throw new AppError(404, 'ITEM_NOT_FOUND', 'Item report not found.');
      }
      const updated = await store.updateItem(existing.id, parsed);
      platform.invalidateStatsCache();
      await store.createAuditLog({
        id: crypto.randomUUID(),
        actorId: req.user!.uid,
        actorEmail: req.user!.email,
        actorRole: 'admin',
        action: 'admin_item_updated',
        targetType: 'item',
        targetId: existing.id,
        details: { previousStatus: existing.status, patch: parsed },
        createdAt: new Date().toISOString(),
      });
      res.json({ item: updated });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/admin/items/:id', async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = idParamSchema.parse(req.params.id);
      const existing = await store.getItem(id);
      if (!existing) {
        throw new AppError(404, 'ITEM_NOT_FOUND', 'Item report not found.');
      }

      if (existing.imageStoragePath) {
        await storage.deleteItemImage(existing.imageStoragePath).catch(() => undefined);
      }
      const deletedMatches = await store.deleteMatchesForItem(id);
      await store.deleteItem(id);
      platform.invalidateStatsCache();

      await store.createAuditLog({
        id: crypto.randomUUID(),
        actorId: req.user!.uid,
        actorEmail: req.user!.email,
        actorRole: 'admin',
        action: 'admin_item_deleted',
        targetType: 'item',
        targetId: id,
        details: {
          deletedMatches,
          hadImage: Boolean(existing.imageStoragePath),
        },
        createdAt: new Date().toISOString(),
      });
      res.json({ success: true, deletedMatches });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/claims', async (req: AuthenticatedRequest, res, next) => {
    try {
      const query = adminClaimQuerySchema.parse(req.query);
      const claims = await store.listAllClaims(query.status);

      const uniqueIds = new Set<string>();
      for (const c of claims) {
        uniqueIds.add(c.foundItemId);
        if (c.lostItemId) uniqueIds.add(c.lostItemId);
      }

      const itemMap = new Map<string, Awaited<ReturnType<typeof store.getItem>>>();
      await Promise.all(
        [...uniqueIds].map(async (id) => {
          itemMap.set(id, await store.getItem(id));
        })
      );

      const enriched = claims.map((claim) => {
        const foundItem = itemMap.get(claim.foundItemId) ?? null;
        const lostItem = claim.lostItemId
          ? (itemMap.get(claim.lostItemId) ?? null)
          : null;
        return {
          claim: toSanitizedClaim(claim, req.user!),
          foundItem: foundItem ? toPublicItem(foundItem, req.user) : null,
          lostItem: lostItem ? toPublicItem(lostItem, req.user) : null,
          foundItemPrivateCharacteristics: foundItem?.identifyingCharacteristics ?? null,
        };
      });

      res.json({ claims: enriched });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/claims/:id/review', async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = idParamSchema.parse(req.params.id);
      const parsed = reviewClaimSchema.parse(req.body);
      const updated = await platform.reviewClaim({
        admin: req.user!,
        claimId: id,
        input: parsed,
      });
      res.json({ claim: toSanitizedClaim(updated, req.user!) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/matches', async (req: AuthenticatedRequest, res, next) => {
    try {
      const matches = await store.listAllMatches(200);
      const enriched = await platform.enrichMatches(matches, req.user);
      res.json({ matches: enriched });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/audit-logs', async (_req, res, next) => {
    try {
      const logs = await store.listAuditLogs(100);
      res.json({ logs });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
