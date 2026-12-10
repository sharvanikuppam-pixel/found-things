import crypto from 'node:crypto';
import type {
  AgentWorkflowStep,
  ClaimRecord,
  ItemReport,
  MatchRecord,
} from '@lost-found/shared';
import type { DataStore } from '../repositories/interfaces';
import { logger } from '../utils/logger';

/**
 * NotificationAgent: Generates privacy-preserving in-app notifications
 * for matches, claim submissions, review decisions, and recoveries.
 */
export class NotificationAgent {
  constructor(private readonly store: DataStore) {}

  async notifyPotentialMatches(
    matches: MatchRecord[],
    itemsById: Map<string, ItemReport>
  ): Promise<AgentWorkflowStep> {
    if (matches.length === 0) {
      return {
        agent: 'NotificationAgent',
        status: 'skipped',
        summary: 'No new potential matches required notifications.',
      };
    }

    const now = new Date().toISOString();
    await Promise.all(
      matches.flatMap((record) => {
        const lostItem = itemsById.get(record.lostItemId);
        const foundItem = itemsById.get(record.foundItemId);
        if (!lostItem || !foundItem) return [];

        return [
          this.store.createNotification({
            id: crypto.randomUUID(),
            userId: lostItem.reporterId,
            type: 'match_found',
            title: `Potential match (${record.score}%) for "${lostItem.itemName}"`,
            message: `A found item in ${foundItem.location.areaLabel} matched ${record.score}% (${record.confidenceLevel} confidence). Review similarities and request ownership verification if it is yours.`,
            relatedItemId: lostItem.id,
            relatedMatchId: record.id,
            read: false,
            createdAt: now,
          }),
          this.store.createNotification({
            id: crypto.randomUUID(),
            userId: foundItem.reporterId,
            type: 'match_found',
            title: `Potential match (${record.score}%) for found "${foundItem.itemName}"`,
            message: `A lost item report matched ${record.score}% with the item you found. An owner may submit a verification request soon.`,
            relatedItemId: foundItem.id,
            relatedMatchId: record.id,
            read: false,
            createdAt: now,
          }),
        ];
      })
    );

    const notifTraceSummary = `Dispatched ${matches.length * 2} match alert notification(s).`;
    logger.info('NotificationAgent dispatched match alerts', {
      matchCount: matches.length,
    });

    return {
      agent: 'NotificationAgent',
      status: 'completed',
      summary: notifTraceSummary,
    };
  }

  async notifyClaimSubmitted(params: {
    claim: ClaimRecord;
    foundItem: ItemReport;
    claimantName: string;
  }): Promise<void> {
    const { claim, foundItem, claimantName } = params;
    const now = new Date().toISOString();
    const admins = await this.store.listAdminUsers();

    await Promise.all([
      this.store.createNotification({
        id: crypto.randomUUID(),
        userId: claim.claimantId,
        type: 'claim_submitted',
        title: 'Ownership verification submitted',
        message: `Your claim for "${foundItem.itemName}" is pending administrator review.`,
        relatedItemId: foundItem.id,
        relatedClaimId: claim.id,
        relatedMatchId: claim.matchId ?? null,
        read: false,
        createdAt: now,
      }),
      this.store.createNotification({
        id: crypto.randomUUID(),
        userId: foundItem.reporterId,
        type: 'claim_submitted',
        title: `Verification requested for "${foundItem.itemName}"`,
        message:
          'A user submitted private ownership details for the item you reported. An administrator is reviewing the claim; no personal details are shared until verified.',
        relatedItemId: foundItem.id,
        relatedClaimId: claim.id,
        read: false,
        createdAt: now,
      }),
      ...admins
        .filter((a) => a.uid !== claim.claimantId && a.uid !== foundItem.reporterId)
        .map((admin) =>
          this.store.createNotification({
            id: crypto.randomUUID(),
            userId: admin.uid,
            type: 'claim_submitted',
            title: `New claim pending review: "${foundItem.itemName}"`,
            message: `${claimantName} submitted private verification details for review.`,
            relatedItemId: foundItem.id,
            relatedClaimId: claim.id,
            read: false,
            createdAt: now,
          })
        ),
    ]);
  }

  async notifyClaimReviewed(params: {
    claim: ClaimRecord;
    foundItem: ItemReport;
    decision: 'approved' | 'rejected' | 'recovered';
    reviewNotes: string;
  }): Promise<void> {
    const { claim, foundItem, decision, reviewNotes } = params;
    const now = new Date().toISOString();

    if (decision === 'approved') {
      await Promise.all([
        this.store.createNotification({
          id: crypto.randomUUID(),
          userId: claim.claimantId,
          type: 'claim_approved',
          title: `Ownership claim approved: "${foundItem.itemName}"`,
          message: `An administrator approved your verification claim. Review notes: ${reviewNotes}`,
          relatedItemId: foundItem.id,
          relatedClaimId: claim.id,
          read: false,
          createdAt: now,
        }),
        this.store.createNotification({
          id: crypto.randomUUID(),
          userId: claim.foundReporterId,
          type: 'claim_approved',
          title: `Owner verified for "${foundItem.itemName}"`,
          message:
            'An administrator verified the rightful owner of the item you found. Follow platform handover guidance to complete recovery.',
          relatedItemId: foundItem.id,
          relatedClaimId: claim.id,
          read: false,
          createdAt: now,
        }),
      ]);
      return;
    }

    if (decision === 'rejected') {
      await this.store.createNotification({
        id: crypto.randomUUID(),
        userId: claim.claimantId,
        type: 'claim_rejected',
        title: `Ownership claim not approved: "${foundItem.itemName}"`,
        message: `Your claim could not be verified. Reviewer notes: ${reviewNotes}`,
        relatedItemId: foundItem.id,
        relatedClaimId: claim.id,
        read: false,
        createdAt: now,
      });
      return;
    }

    await Promise.all([
      this.store.createNotification({
        id: crypto.randomUUID(),
        userId: claim.claimantId,
        type: 'item_recovered',
        title: `Item recovered: "${foundItem.itemName}"`,
        message: 'Your item has been marked as successfully recovered. Case closed!',
        relatedItemId: foundItem.id,
        relatedClaimId: claim.id,
        read: false,
        createdAt: now,
      }),
      this.store.createNotification({
        id: crypto.randomUUID(),
        userId: claim.foundReporterId,
        type: 'item_recovered',
        title: `Handover complete: "${foundItem.itemName}"`,
        message: 'Thank you for helping return this item! The recovery has been recorded.',
        relatedItemId: foundItem.id,
        relatedClaimId: claim.id,
        read: false,
        createdAt: now,
      }),
    ]);
  }
}
