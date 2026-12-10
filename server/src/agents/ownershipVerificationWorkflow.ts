import crypto from 'node:crypto';
import type { ClaimRecord, UserProfile } from '@lost-found/shared';
import type { createClaimSchema, reviewClaimSchema } from '@lost-found/shared';
import type { z } from 'zod';
import { AppError } from '../middleware/errorHandler';
import type { DataStore } from '../repositories/interfaces';
import { logger } from '../utils/logger';
import type { NotificationAgent } from './notificationAgent';

type CreateClaimInput = z.infer<typeof createClaimSchema>;
type ReviewClaimInput = z.infer<typeof reviewClaimSchema>;

/**
 * OwnershipVerificationWorkflow: Manages private claim submission, anti-duplication,
 * strict admin review state transitions, item/match updates, and audit logs.
 */
export class OwnershipVerificationWorkflow {
  constructor(
    private readonly store: DataStore,
    private readonly notifications: NotificationAgent
  ) {}

  async submitClaim(params: {
    user: UserProfile;
    input: CreateClaimInput;
  }): Promise<ClaimRecord> {
    const { user, input } = params;
    const foundItem = await this.store.getItem(input.foundItemId);

    if (!foundItem || foundItem.type !== 'found') {
      throw new AppError(404, 'FOUND_ITEM_NOT_FOUND', 'Found item report was not found.');
    }

    if (foundItem.status === 'recovered' || foundItem.status === 'archived') {
      throw new AppError(
        409,
        'ITEM_NOT_CLAIMABLE',
        'This item has already been recovered or archived.'
      );
    }

    if (foundItem.reporterId === user.uid) {
      throw new AppError(
        400,
        'SELF_CLAIM_NOT_ALLOWED',
        'You cannot submit an ownership claim on an item you reported as found.'
      );
    }

    if (input.lostItemId) {
      const lostItem = await this.store.getItem(input.lostItemId);
      if (!lostItem || lostItem.type !== 'lost') {
        throw new AppError(404, 'LOST_ITEM_NOT_FOUND', 'Referenced lost item was not found.');
      }
      if (lostItem.reporterId !== user.uid && user.role !== 'admin') {
        throw new AppError(
          403,
          'FORBIDDEN',
          'You can only link your own lost item report to a claim.'
        );
      }
    }

    if (input.matchId) {
      const match = await this.store.getMatch(input.matchId);
      if (!match || match.foundItemId !== foundItem.id) {
        throw new AppError(404, 'MATCH_NOT_FOUND', 'Referenced match record was not found.');
      }
    }

    const existing = await this.store.findExistingClaim(user.uid, foundItem.id);
    if (existing) {
      throw new AppError(
        409,
        'DUPLICATE_CLAIM',
        'You already have an active ownership claim for this item.'
      );
    }

    const now = new Date().toISOString();
    const claim: ClaimRecord = {
      id: crypto.randomUUID(),
      matchId: input.matchId ?? null,
      lostItemId: input.lostItemId ?? null,
      foundItemId: foundItem.id,
      claimantId: user.uid,
      claimantName: user.displayName,
      claimantEmail: user.email,
      foundReporterId: foundItem.reporterId,
      privateVerificationDetails: input.privateVerificationDetails,
      ownershipProofNotes: input.ownershipProofNotes,
      contactMessage: input.contactMessage,
      status: 'pending',
      reviewedBy: null,
      reviewNotes: null,
      reviewedAt: null,
      recoveredAt: null,
      createdAt: now,
      updatedAt: now,
    };

    await this.store.createClaim(claim);
    await this.store.updateItem(foundItem.id, { status: 'under_review' });

    if (input.matchId) {
      await this.store.updateMatchStatus(input.matchId, 'claim_pending');
    }

    await this.store.createAuditLog({
      id: crypto.randomUUID(),
      actorId: user.uid,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'claim_submitted',
      targetType: 'claim',
      targetId: claim.id,
      details: {
        foundItemId: foundItem.id,
        matchId: input.matchId ?? null,
      },
      createdAt: now,
    });

    await this.notifications.notifyClaimSubmitted({
      claim,
      foundItem,
      claimantName: user.displayName,
    });

    logger.info('OwnershipVerificationWorkflow submitted claim', {
      claimId: claim.id,
      foundItemId: foundItem.id,
    });

    return claim;
  }

  async reviewClaim(params: {
    admin: UserProfile;
    claimId: string;
    input: ReviewClaimInput;
  }): Promise<ClaimRecord> {
    const { admin, claimId, input } = params;
    const existing = await this.store.getClaim(claimId);
    if (!existing) {
      throw new AppError(404, 'CLAIM_NOT_FOUND', 'Ownership claim was not found.');
    }

    if (existing.status === 'recovered') {
      throw new AppError(
        409,
        'CLAIM_ALREADY_CLOSED',
        'This recovery case is already closed and cannot be modified.'
      );
    }

    if (existing.status === 'rejected' && input.decision === 'recovered') {
      throw new AppError(
        409,
        'INVALID_CLAIM_TRANSITION',
        'A rejected claim cannot be marked recovered without first approving ownership.'
      );
    }

    const foundItem = await this.store.getItem(existing.foundItemId);
    if (!foundItem) {
      throw new AppError(404, 'FOUND_ITEM_NOT_FOUND', 'Associated found item was not found.');
    }

    const now = new Date().toISOString();
    const updated = await this.store.updateClaim(claimId, {
      status: input.decision,
      reviewedBy: admin.uid,
      reviewNotes: input.reviewNotes,
      reviewedAt: existing.reviewedAt ?? now,
      recoveredAt: input.decision === 'recovered' ? now : existing.recoveredAt ?? null,
    });

    if (!updated) {
      throw new AppError(404, 'CLAIM_NOT_FOUND', 'Claim could not be updated.');
    }

    if (input.decision === 'approved') {
      await this.store.updateItem(foundItem.id, { status: 'matched' });
      if (existing.lostItemId) {
        await this.store.updateItem(existing.lostItemId, { status: 'matched' });
      }
      if (existing.matchId) {
        await this.store.updateMatchStatus(existing.matchId, 'approved');
      }
    } else if (input.decision === 'rejected') {
      const pendingClaims = await this.store.listAllClaims('pending');
      const hasOtherPending = pendingClaims.some(
        (c) => c.foundItemId === foundItem.id && c.id !== claimId
      );
      if (!hasOtherPending && foundItem.status === 'under_review') {
        await this.store.updateItem(foundItem.id, { status: 'active' });
      }
      if (existing.matchId) {
        await this.store.updateMatchStatus(existing.matchId, 'rejected');
      }
    } else if (input.decision === 'recovered') {
      await this.store.updateItem(foundItem.id, { status: 'recovered' });
      if (existing.lostItemId) {
        await this.store.updateItem(existing.lostItemId, { status: 'recovered' });
      }
      if (existing.matchId) {
        await this.store.updateMatchStatus(existing.matchId, 'recovered');
      }
    }

    await this.store.createAuditLog({
      id: crypto.randomUUID(),
      actorId: admin.uid,
      actorEmail: admin.email,
      actorRole: 'admin',
      action: `claim_${input.decision}`,
      targetType: 'claim',
      targetId: claimId,
      details: {
        foundItemId: foundItem.id,
        claimantId: existing.claimantId,
        reviewNotes: input.reviewNotes,
      },
      createdAt: now,
    });

    await this.notifications.notifyClaimReviewed({
      claim: updated,
      foundItem,
      decision: input.decision,
      reviewNotes: input.reviewNotes,
    });

    logger.info('OwnershipVerificationWorkflow reviewed claim', {
      claimId,
      decision: input.decision,
      adminId: admin.uid,
    });

    return updated;
  }
}
