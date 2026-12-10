import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  DEFAULT_MATCHING_WEIGHTS,
  createClaimSchema,
  idParamSchema,
  matchingWeightsSchema,
} from '@lost-found/shared';
import type { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import type { DataStore } from '../repositories/interfaces';
import type { PlatformService } from '../services/platformService';
import { toSanitizedClaim } from '../utils/sanitizer';

const evaluateMatchRequestSchema = z.object({
  itemId: idParamSchema,
  weights: matchingWeightsSchema.optional(),
});

export function createMatchesClaimsRouter(deps: {
  store: DataStore;
  platform: PlatformService;
  requireAuth: RequestHandler;
  claimLimiter: RequestHandler;
}) {
  const router = Router();
  const { store, platform, requireAuth, claimLimiter } = deps;

  router.get('/matches', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const matches = await store.listMatchesForUser(req.user!.uid);
      const enriched = await platform.enrichMatches(matches, req.user);
      res.json({ matches: enriched });
    } catch (err) {
      next(err);
    }
  });

  router.post('/matches/evaluate', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = evaluateMatchRequestSchema.parse(req.body);
      const item = await store.getItem(parsed.itemId);
      if (!item) {
        throw new AppError(404, 'ITEM_NOT_FOUND', 'Item report was not found.');
      }

      if (item.reporterId !== req.user!.uid && req.user!.role !== 'admin') {
        throw new AppError(
          403,
          'FORBIDDEN',
          'You can only evaluate matches for your own item reports.'
        );
      }

      const weights = parsed.weights ?? DEFAULT_MATCHING_WEIGHTS;
      const matches = await platform.evaluateAndPersistMatchesForItem(item, weights);
      const enriched = await platform.enrichMatches(matches, req.user);
      res.json({ matches: enriched });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/claims',
    requireAuth,
    claimLimiter,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const parsed = createClaimSchema.parse(req.body);
        const claim = await platform.submitClaim({
          user: req.user!,
          input: parsed,
        });
        res.status(201).json({ claim: toSanitizedClaim(claim, req.user!) });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/claims/mine', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const claims = await store.listClaimsForUser(req.user!.uid);
      const itemIds = [...new Set(claims.map((c) => c.foundItemId))];
      const itemMap = new Map<string, Awaited<ReturnType<typeof store.getItem>>>();
      await Promise.all(
        itemIds.map(async (id) => {
          itemMap.set(id, await store.getItem(id));
        })
      );

      res.json({
        claims: claims.map((c) => {
          const sanitized = toSanitizedClaim(c, req.user!);
          const foundItem = itemMap.get(c.foundItemId);
          return {
            ...sanitized,
            foundItemSummary: foundItem
              ? {
                  itemName: foundItem.itemName,
                  category: foundItem.category,
                  areaLabel: foundItem.location.areaLabel,
                  status: foundItem.status,
                }
              : null,
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/claims/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const id = idParamSchema.parse(req.params.id);
      const claim = await store.getClaim(id);
      if (!claim) {
        throw new AppError(404, 'CLAIM_NOT_FOUND', 'Ownership claim was not found.');
      }

      const isClaimant = claim.claimantId === req.user!.uid;
      const isAdmin = req.user!.role === 'admin';
      if (!isClaimant && !isAdmin) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'You are not authorized to access this ownership claim.'
        );
      }

      res.json({ claim: toSanitizedClaim(claim, req.user!) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
