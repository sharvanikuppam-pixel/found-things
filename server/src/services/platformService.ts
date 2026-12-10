import crypto from 'node:crypto';
import {
  DEFAULT_MATCHING_WEIGHTS,
  type AdminDashboardStats,
  type AgentWorkflowStep,
  type ClaimRecord,
  type EnrichedMatchView,
  type ItemReport,
  type MatchRecord,
  type MatchingWeights,
  type PublicPlatformStats,
  type UserProfile,
} from '@lost-found/shared';
import type { z } from 'zod';
import type { createClaimSchema, createItemSchema, reviewClaimSchema } from '@lost-found/shared';
import { ImageAnalysisAgent } from '../agents/imageAnalysisAgent';
import { ItemClassificationAgent } from '../agents/itemClassificationAgent';
import { MatchingAgent } from '../agents/matchingAgent';
import { NotificationAgent } from '../agents/notificationAgent';
import { OwnershipVerificationWorkflow } from '../agents/ownershipVerificationWorkflow';
import type { AppConfig } from '../config/env';
import type { DataStore } from '../repositories/interfaces';
import { toPublicItem, validateUploadedImage } from '../utils/sanitizer';
import type { AiAnalyzer } from './geminiService';
import { optimizeItemImage } from './imageOptimizer';
import { tokenize } from './matchingEngine';
import type { ImageStorageService } from './storageService';

type CreateItemInput = z.infer<typeof createItemSchema>;
type CreateClaimInput = z.infer<typeof createClaimSchema>;
type ReviewClaimInput = z.infer<typeof reviewClaimSchema>;

export interface PlatformDependencies {
  config: AppConfig;
  store: DataStore;
  ai: AiAnalyzer;
  storage: ImageStorageService;
}

export class PlatformService {
  private readonly imageAgent: ImageAnalysisAgent;
  private readonly classificationAgent: ItemClassificationAgent;
  private readonly matchingAgent: MatchingAgent;
  private readonly notificationAgent: NotificationAgent;
  private readonly verificationWorkflow: OwnershipVerificationWorkflow;
  private publicStatsCache: { stats: PublicPlatformStats; expiresAt: number } | null =
    null;
  private adminAnalyticsCache: {
    analytics: AdminDashboardStats;
    expiresAt: number;
  } | null = null;

  constructor(private readonly deps: PlatformDependencies) {
    this.imageAgent = new ImageAnalysisAgent(deps.ai);
    this.classificationAgent = new ItemClassificationAgent();
    this.matchingAgent = new MatchingAgent(deps.store, deps.config.matchMinScore);
    this.notificationAgent = new NotificationAgent(deps.store);
    this.verificationWorkflow = new OwnershipVerificationWorkflow(
      deps.store,
      this.notificationAgent
    );
  }

  invalidateStatsCache(): void {
    this.publicStatsCache = null;
    this.adminAnalyticsCache = null;
  }

  private async dispatchMatchNotifications(
    sourceItem: ItemReport,
    newlyCreated: MatchRecord[]
  ): Promise<AgentWorkflowStep> {
    const itemsMap = new Map<string, ItemReport>([[sourceItem.id, sourceItem]]);
    if (newlyCreated.length > 0) {
      await Promise.all(
        newlyCreated.map(async (m) => {
          const otherId =
            m.lostItemId === sourceItem.id ? m.foundItemId : m.lostItemId;
          if (!itemsMap.has(otherId)) {
            const other = await this.deps.store.getItem(otherId);
            if (other) itemsMap.set(otherId, other);
          }
        })
      );
    }
    return this.notificationAgent.notifyPotentialMatches(newlyCreated, itemsMap);
  }

  async createItemReport(params: {
    user: UserProfile;
    input: CreateItemInput;
    file?: { buffer: Buffer; mimetype: string } | null;
  }): Promise<{
    item: ItemReport;
    matchesCreated: MatchRecord[];
    workflowTrace: AgentWorkflowStep[];
  }> {
    const { user, input, file } = params;
    const itemId = crypto.randomUUID();
    const now = new Date().toISOString();
    const workflowTrace: AgentWorkflowStep[] = [];

    let imageUrl: string | null = null;
    let imageStoragePath: string | null = null;
    let validatedImage = null;

    if (file) {
      const validated = validateUploadedImage(file.buffer, file.mimetype);
      validatedImage = await optimizeItemImage(validated);
    }

    // Run Storage upload and ImageAnalysisAgent concurrently
    const [uploadOutcome, imageOutcome] = await Promise.all([
      validatedImage
        ? this.deps.storage
            .uploadItemImage(input.type, itemId, validatedImage)
            .catch(() => null)
        : Promise.resolve(null),
      this.imageAgent.run({
        image: validatedImage,
        itemName: input.itemName,
        description: input.description,
      }),
    ]);

    if (uploadOutcome) {
      imageUrl = uploadOutcome.imageUrl;
      imageStoragePath = uploadOutcome.storagePath;
    }
    workflowTrace.push(imageOutcome.trace);

    // Run ItemClassificationAgent
    const classification = this.classificationAgent.run({
      userCategory: input.category,
      userSensitiveFlag: input.isSensitiveOrValuable,
      aiAnalysis: imageOutcome.analysis,
    });
    workflowTrace.push(classification.trace);

    const searchTokens = Array.from(
      new Set(
        tokenize(
          [
            input.itemName,
            classification.resolvedCategory,
            input.location.areaLabel,
            imageOutcome.analysis?.brand ?? '',
            imageOutcome.analysis?.objectLabel ?? '',
          ].join(' ')
        )
      )
    ).slice(0, 30);

    const item: ItemReport = {
      id: itemId,
      type: input.type,
      reporterId: user.uid,
      reporterName: user.displayName,
      itemName: input.itemName,
      category: classification.resolvedCategory,
      description: input.description,
      identifyingCharacteristics: input.identifyingCharacteristics,
      eventDateTime: new Date(input.eventDateTime).toISOString(),
      location: {
        areaLabel: input.location.areaLabel,
        exactSpot: input.location.exactSpot,
        latitude: input.location.latitude ?? null,
        longitude: input.location.longitude ?? null,
      },
      contactPreference: input.contactPreference,
      contactValue: input.contactValue,
      isSensitiveOrValuable: classification.isSensitiveOrValuable,
      imageUrl,
      imageStoragePath,
      aiAnalysis: imageOutcome.analysis,
      aiAnalysisStatus: imageOutcome.status,
      searchTokens,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };

    try {
      await this.deps.store.createItem(item);

      await this.deps.store.createAuditLog({
        id: crypto.randomUUID(),
        actorId: user.uid,
        actorEmail: user.email,
        actorRole: user.role,
        action: `item_${input.type}_reported`,
        targetType: 'item',
        targetId: item.id,
        details: {
          category: item.category,
          aiAnalysisStatus: item.aiAnalysisStatus,
          isSensitiveOrValuable: item.isSensitiveOrValuable,
        },
        createdAt: now,
      });
    } catch (err) {
      // Prevent orphaned Firebase Storage blobs if Firestore persistence fails
      if (imageStoragePath) {
        await this.deps.storage
          .deleteItemImage(imageStoragePath)
          .catch(() => undefined);
      }
      throw err;
    }

    // Run MatchingAgent
    const matchingResult = await this.matchingAgent.runForItem(item);
    workflowTrace.push(matchingResult.trace);

    // Run NotificationAgent for newly discovered matches
    const notifTrace = await this.dispatchMatchNotifications(
      item,
      matchingResult.newlyCreated
    );
    workflowTrace.push(notifTrace);
    this.invalidateStatsCache();

    return {
      item,
      matchesCreated: matchingResult.matches,
      workflowTrace,
    };
  }

  async evaluateAndPersistMatchesForItem(
    item: ItemReport,
    weights: MatchingWeights = DEFAULT_MATCHING_WEIGHTS
  ): Promise<MatchRecord[]> {
    const result = await this.matchingAgent.runForItem(item, weights);
    if (result.newlyCreated.length > 0) {
      await this.dispatchMatchNotifications(item, result.newlyCreated);
      this.invalidateStatsCache();
    }
    return result.matches;
  }

  async enrichMatches(
    matches: MatchRecord[],
    viewer?: Pick<UserProfile, 'uid' | 'role'> | null
  ): Promise<EnrichedMatchView[]> {
    const itemIds = new Set<string>();
    for (const m of matches) {
      itemIds.add(m.lostItemId);
      itemIds.add(m.foundItemId);
    }

    const itemMap = new Map<string, ItemReport>();
    await Promise.all(
      [...itemIds].map(async (id) => {
        const item = await this.deps.store.getItem(id);
        if (item) itemMap.set(id, item);
      })
    );

    const enriched: EnrichedMatchView[] = [];
    for (const match of matches) {
      const lostItem = itemMap.get(match.lostItemId);
      const foundItem = itemMap.get(match.foundItemId);
      if (!lostItem || !foundItem) continue;
      enriched.push({
        match,
        lostItem: toPublicItem(lostItem, viewer),
        foundItem: toPublicItem(foundItem, viewer),
      });
    }

    return enriched;
  }

  async submitClaim(params: {
    user: UserProfile;
    input: CreateClaimInput;
  }): Promise<ClaimRecord> {
    const res = await this.verificationWorkflow.submitClaim(params);
    this.invalidateStatsCache();
    return res;
  }

  async reviewClaim(params: {
    admin: UserProfile;
    claimId: string;
    input: ReviewClaimInput;
  }): Promise<ClaimRecord> {
    const res = await this.verificationWorkflow.reviewClaim(params);
    this.invalidateStatsCache();
    return res;
  }

  async getPublicStats(): Promise<PublicPlatformStats> {
    if (this.publicStatsCache && Date.now() < this.publicStatsCache.expiresAt) {
      return this.publicStatsCache.stats;
    }

    const stats = await this.deps.store.getPlatformCounts();
    this.publicStatsCache = {
      stats,
      expiresAt: Date.now() + 30_000,
    };
    return stats;
  }

  async getAdminAnalytics(): Promise<AdminDashboardStats> {
    if (this.adminAnalyticsCache && Date.now() < this.adminAnalyticsCache.expiresAt) {
      return this.adminAnalyticsCache.analytics;
    }

    const analytics = await this.deps.store.getAdminAnalyticsSummary();
    this.adminAnalyticsCache = {
      analytics,
      expiresAt: Date.now() + 15_000,
    };
    return analytics;
  }
}
