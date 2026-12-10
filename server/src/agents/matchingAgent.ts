import {
  DEFAULT_MATCHING_WEIGHTS,
  type AgentWorkflowStep,
  type ItemCategory,
  type ItemReport,
  type MatchRecord,
  type MatchingWeights,
} from '@lost-found/shared';
import type { DataStore } from '../repositories/interfaces';
import { evaluateMatch } from '../services/matchingEngine';
import { logger } from '../utils/logger';

const RELATED_PAIR_KEYS = new Set([
  'Wallet & Cards|Documents & IDs',
  'Documents & IDs|Wallet & Cards',
  'Bags & Luggage|Clothing & Accessories',
  'Clothing & Accessories|Bags & Luggage',
  'Jewelry & Watches|Clothing & Accessories',
  'Clothing & Accessories|Jewelry & Watches',
  'Electronics|Sports & Outdoors',
  'Sports & Outdoors|Electronics',
]);

function arePotentiallyCompatibleCategories(
  a: ItemReport,
  b: ItemReport
): boolean {
  if (a.category === b.category) return true;
  if (a.category === 'Other' || b.category === 'Other') return true;
  const key = `${a.category}|${b.category}`;
  if (RELATED_PAIR_KEYS.has(key)) return true;

  const aAi: ItemCategory | undefined = a.aiAnalysis?.probableCategory;
  const bAi: ItemCategory | undefined = b.aiAnalysis?.probableCategory;
  if (aAi && (aAi === b.category || aAi === bAi)) return true;
  if (bAi && bAi === a.category) return true;

  return false;
}

function isTimelinePlausible(lost: ItemReport, found: ItemReport): boolean {
  const lostMs = Date.parse(lost.eventDateTime);
  const foundMs = Date.parse(found.eventDateTime);
  if (Number.isNaN(lostMs) || Number.isNaN(foundMs)) return true;
  const diffDays = (foundMs - lostMs) / (1000 * 60 * 60 * 24);
  // Skip items found more than 7 days before the reported loss
  return diffDays >= -7;
}

export interface MatchingAgentResult {
  matches: MatchRecord[];
  newlyCreated: MatchRecord[];
  evaluatedCount: number;
  skippedCount: number;
  trace: AgentWorkflowStep;
}

/**
 * MatchingAgent: Pre-filters opposite-type reports by status, reporter, category, and timeline,
 * then executes explainable 7-dimension scoring and persists candidate matches.
 */
export class MatchingAgent {
  constructor(
    private readonly store: DataStore,
    private readonly minScore: number
  ) {}

  async runForItem(
    item: ItemReport,
    weights: MatchingWeights = DEFAULT_MATCHING_WEIGHTS
  ): Promise<MatchingAgentResult> {
    const oppositeType = item.type === 'lost' ? 'found' : 'lost';
    const rawCandidates = await this.store.listItems({
      type: oppositeType,
      limit: 200,
    });

    const matches: MatchRecord[] = [];
    const newlyCreated: MatchRecord[] = [];
    const now = new Date().toISOString();
    let evaluatedCount = 0;
    let skippedCount = 0;

    for (const candidate of rawCandidates) {
      if (
        candidate.status === 'recovered' ||
        candidate.status === 'archived' ||
        candidate.reporterId === item.reporterId
      ) {
        skippedCount++;
        continue;
      }

      const lostItem = item.type === 'lost' ? item : candidate;
      const foundItem = item.type === 'found' ? item : candidate;

      if (
        !arePotentiallyCompatibleCategories(lostItem, foundItem) ||
        !isTimelinePlausible(lostItem, foundItem)
      ) {
        skippedCount++;
        continue;
      }

      evaluatedCount++;
      const evaluation = evaluateMatch(lostItem, foundItem, weights);
      if (evaluation.score < this.minScore) {
        continue;
      }

      const matchId = `${lostItem.id}__${foundItem.id}`;
      const existing = await this.store.getMatch(matchId);

      const record: MatchRecord = {
        id: matchId,
        lostItemId: lostItem.id,
        foundItemId: foundItem.id,
        lostReporterId: lostItem.reporterId,
        foundReporterId: foundItem.reporterId,
        status: existing?.status ?? 'potential',
        ...evaluation,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };

      await this.store.upsertMatch(record);
      matches.push(record);
      if (!existing) {
        newlyCreated.push(record);
      }
    }

    matches.sort((a, b) => b.score - a.score);

    logger.info('MatchingAgent completed', {
      sourceItemId: item.id,
      evaluatedCount,
      skippedCount,
      matchesFound: matches.length,
      newlyCreated: newlyCreated.length,
    });

    return {
      matches,
      newlyCreated,
      evaluatedCount,
      skippedCount,
      trace: {
        agent: 'MatchingAgent',
        status: 'completed',
        summary: `Evaluated ${evaluatedCount} compatible candidates (${skippedCount} pre-filtered); ${matches.length} potential match(es) scored >= ${this.minScore}%.`,
      },
    };
  }
}
