import crypto from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import {
  createItemSchema,
  idParamSchema,
  itemListQuerySchema,
  sanitizeText,
  updateItemStatusSchema,
} from '@lost-found/shared';
import type { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { imageUploadMiddleware } from '../middleware/upload';
import type { DataStore } from '../repositories/interfaces';
import type { AiAnalyzer } from '../services/geminiService';
import { optimizeItemImage } from '../services/imageOptimizer';
import type { PlatformService } from '../services/platformService';
import { toPublicItem, validateUploadedImage } from '../utils/sanitizer';

function parseItemPayload(body: Record<string, unknown>): unknown {
  if (typeof body.payload === 'string') {
    try {
      return JSON.parse(body.payload);
    } catch {
      throw new AppError(400, 'INVALID_PAYLOAD', 'Malformed JSON in item payload field.');
    }
  }

  if (typeof body.location === 'string') {
    try {
      return {
        ...body,
        location: JSON.parse(body.location),
        isSensitiveOrValuable:
          body.isSensitiveOrValuable === 'true' || body.isSensitiveOrValuable === true,
      };
    } catch {
      throw new AppError(400, 'INVALID_LOCATION', 'Malformed location JSON.');
    }
  }

  return body;
}

export function createItemsRouter(deps: {
  store: DataStore;
  platform: PlatformService;
  ai: AiAnalyzer;
  requireAuth: RequestHandler;
  optionalAuth: RequestHandler;
  uploadLimiter: RequestHandler;
}) {
  const router = Router();
  const { store, platform, ai, requireAuth, optionalAuth, uploadLimiter } = deps;

  router.post(
    '/ai/analyze-image',
    requireAuth,
    uploadLimiter,
    imageUploadMiddleware.single('image'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        if (!req.file) {
          throw new AppError(400, 'IMAGE_REQUIRED', 'Please upload an image file to analyze.');
        }

        const validated = validateUploadedImage(req.file.buffer, req.file.mimetype);
        const optimized = await optimizeItemImage(validated);
        const itemName =
          typeof req.body?.itemName === 'string'
            ? sanitizeText(req.body.itemName).slice(0, 120)
            : undefined;
        const userDescription =
          typeof req.body?.description === 'string'
            ? sanitizeText(req.body.description).slice(0, 600)
            : undefined;

        const result = await ai.analyzeImage({
          buffer: optimized.buffer,
          mimeType: optimized.mimeType,
          itemName,
          userDescription,
        });

        if (result.status === 'unavailable') {
          res.status(503).json({
            status: 'unavailable',
            analysis: null,
            message: result.errorMessage || 'AI service is currently unavailable.',
          });
          return;
        }

        res.json({
          status: result.status,
          analysis: result.analysis,
          cached: Boolean(result.cached),
          message: result.errorMessage,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/items', optionalAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const query = itemListQuerySchema.parse(req.query);

      if (query.mine && !req.user) {
        throw new AppError(401, 'UNAUTHORIZED', 'Sign in to view your own reports.');
      }

      const excludeArchived = !query.mine && req.user?.role !== 'admin';
      const result = await store.listItemsPaginated({
        type: query.type,
        category: query.category,
        status: query.status,
        reporterId: query.mine ? req.user!.uid : undefined,
        cursor: query.cursor,
        page: query.page,
        limit: query.limit,
        excludeArchived,
        search: query.search,
      });

      const totalPages = Math.max(1, Math.ceil(result.total / query.limit));

      res.json({
        items: result.items.map((item) => toPublicItem(item, req.user)),
        pagination: {
          page: query.page,
          limit: query.limit,
          total: result.total,
          totalPages,
          hasMore: result.hasMore,
          nextCursor: result.nextCursor,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/items/:id', optionalAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = idParamSchema.parse(req.params.id);
      const item = await store.getItem(id);
      if (!item) {
        throw new AppError(404, 'ITEM_NOT_FOUND', 'Item report was not found.');
      }
      if (
        item.status === 'archived' &&
        req.user?.role !== 'admin' &&
        req.user?.uid !== item.reporterId
      ) {
        throw new AppError(404, 'ITEM_NOT_FOUND', 'Item report was not found.');
      }
      res.json({ item: toPublicItem(item, req.user) });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/items',
    requireAuth,
    uploadLimiter,
    imageUploadMiddleware.single('image'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const rawPayload = parseItemPayload(req.body as Record<string, unknown>);
        const parsed = createItemSchema.parse(rawPayload);

        const { item, matchesCreated, workflowTrace } = await platform.createItemReport({
          user: req.user!,
          input: parsed,
          file: req.file ? { buffer: req.file.buffer, mimetype: req.file.mimetype } : null,
        });

        const enrichedMatches = await platform.enrichMatches(matchesCreated, req.user);

        res.status(201).json({
          item: toPublicItem(item, req.user),
          matchesCreated: enrichedMatches,
          workflowTrace,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch('/items/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = idParamSchema.parse(req.params.id);
      const existing = await store.getItem(id);
      if (!existing) {
        throw new AppError(404, 'ITEM_NOT_FOUND', 'Item report was not found.');
      }

      const isOwner = existing.reporterId === req.user!.uid;
      const isAdmin = req.user!.role === 'admin';
      if (!isOwner && !isAdmin) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'You do not have permission to update this item report.'
        );
      }

      const parsed = updateItemStatusSchema.parse(req.body);
      if (!isAdmin && parsed.status !== 'active' && parsed.status !== 'archived') {
        throw new AppError(
          403,
          'FORBIDDEN',
          'Only administrators or verified claim workflows can set verification or recovery statuses.'
        );
      }
      const updated = await store.updateItem(existing.id, {
        status: parsed.status,
        ...(isAdmin && parsed.isSensitiveOrValuable !== undefined
          ? { isSensitiveOrValuable: parsed.isSensitiveOrValuable }
          : {}),
      });
      platform.invalidateStatsCache();

      await store.createAuditLog({
        id: crypto.randomUUID(),
        actorId: req.user!.uid,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        action: 'item_status_updated',
        targetType: 'item',
        targetId: existing.id,
        details: { previousStatus: existing.status, newStatus: parsed.status },
        createdAt: new Date().toISOString(),
      });

      res.json({ item: toPublicItem(updated!, req.user) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
