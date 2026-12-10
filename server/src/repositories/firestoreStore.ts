import type { Firestore, Query } from 'firebase-admin/firestore';
import {
  ITEM_CATEGORIES,
  type AdminDashboardStats,
  type AuditLogRecord,
  type ClaimRecord,
  type ClaimStatus,
  type ItemCategory,
  type ItemReport,
  type ItemStatus,
  type ItemType,
  type MatchRecord,
  type NotificationRecord,
  type UserProfile,
} from '@lost-found/shared';
import { tokenize } from '../services/matchingEngine';
import type {
  DataStore,
  ItemFilter,
  PaginatedItemQuery,
  PaginatedItemResult,
  PlatformCounts,
} from './interfaces';

const COLLECTIONS = {
  users: 'users',
  items: 'items',
  matches: 'matches',
  claims: 'claims',
  notifications: 'notifications',
  auditLogs: 'auditLogs',
} as const;

export class FirestoreDataStore implements DataStore {
  constructor(private readonly db: Firestore | null) {}

  isConfigured(): boolean {
    return Boolean(this.db);
  }

  private requireDb(): Firestore {
    if (!this.db) {
      throw new Error('Firestore is not configured.');
    }
    return this.db;
  }

  async getUser(uid: string): Promise<UserProfile | null> {
    const snap = await this.requireDb().collection(COLLECTIONS.users).doc(uid).get();
    return snap.exists ? (snap.data() as UserProfile) : null;
  }

  async upsertUser(profile: UserProfile): Promise<UserProfile> {
    await this.requireDb()
      .collection(COLLECTIONS.users)
      .doc(profile.uid)
      .set(profile, { merge: true });
    return profile;
  }

  async listAdminUsers(): Promise<UserProfile[]> {
    const snap = await this.requireDb()
      .collection(COLLECTIONS.users)
      .where('role', '==', 'admin')
      .get();
    return snap.docs.map((d) => d.data() as UserProfile);
  }

  async createItem(item: ItemReport): Promise<ItemReport> {
    await this.requireDb().collection(COLLECTIONS.items).doc(item.id).set(item);
    return item;
  }

  async getItem(id: string): Promise<ItemReport | null> {
    const snap = await this.requireDb().collection(COLLECTIONS.items).doc(id).get();
    return snap.exists ? (snap.data() as ItemReport) : null;
  }

  async listItems(filter: ItemFilter = {}): Promise<ItemReport[]> {
    let query: Query = this.requireDb().collection(COLLECTIONS.items);

    if (filter.type) query = query.where('type', '==', filter.type);
    if (filter.category) query = query.where('category', '==', filter.category);
    if (filter.status) query = query.where('status', '==', filter.status);
    if (filter.reporterId) query = query.where('reporterId', '==', filter.reporterId);

    query = query.orderBy('createdAt', 'desc');
    if (filter.limit) query = query.limit(filter.limit);

    const snap = await query.get();
    return snap.docs.map((d) => d.data() as ItemReport);
  }

  async listItemsPaginated(params: PaginatedItemQuery): Promise<PaginatedItemResult> {
    const db = this.requireDb();
    let baseQuery: Query = db.collection(COLLECTIONS.items);

    if (params.type) baseQuery = baseQuery.where('type', '==', params.type);
    if (params.category) baseQuery = baseQuery.where('category', '==', params.category);
    if (params.status) baseQuery = baseQuery.where('status', '==', params.status);
    if (params.reporterId) {
      baseQuery = baseQuery.where('reporterId', '==', params.reporterId);
    }

    const searchNeedle = params.search?.trim().toLowerCase() ?? '';
    const searchTokens = searchNeedle ? tokenize(searchNeedle) : [];
    if (searchTokens.length > 0) {
      baseQuery = baseQuery.where('searchTokens', 'array-contains', searchTokens[0]);
    }
    const orderedQuery = baseQuery.orderBy('createdAt', 'desc');
    const pageLimit = Math.max(1, Math.min(100, params.limit));

    // Fast server-side Firestore cursor path when no keyword substring search is active
    if (!searchNeedle && !params.excludeArchived) {
      let q = orderedQuery;
      if (params.cursor) {
        const cursorSnap = await db
          .collection(COLLECTIONS.items)
          .doc(params.cursor)
          .get();
        if (cursorSnap.exists) {
          q = q.startAfter(cursorSnap);
        }
      } else if (params.page && params.page > 1) {
        q = q.offset((params.page - 1) * pageLimit);
      }

      const [snap, countSnap] = await Promise.all([
        q.limit(pageLimit + 1).get(),
        orderedQuery.count().get(),
      ]);

      const docs = snap.docs;
      const hasMore = docs.length > pageLimit;
      const slicedDocs = hasMore ? docs.slice(0, pageLimit) : docs;
      const items = slicedDocs.map((d) => d.data() as ItemReport);
      const nextCursor =
        hasMore && slicedDocs.length > 0
          ? slicedDocs[slicedDocs.length - 1].id
          : null;

      return {
        items,
        hasMore,
        nextCursor,
        total: countSnap.data().count,
      };
    }

    // Bounded cursor-batch scan for keyword search or archived exclusion
    const collected: ItemReport[] = [];
    let lastDoc: FirebaseFirestore.QueryDocumentSnapshot | null = null;
    if (params.cursor) {
      const cursorSnap = await db.collection(COLLECTIONS.items).doc(params.cursor).get();
      if (cursorSnap.exists) {
        lastDoc = cursorSnap as FirebaseFirestore.QueryDocumentSnapshot;
      }
    }

    const batchSize = Math.min(50, Math.max(pageLimit * 2, 20));
    const maxBatches = 5;
    let exhausted = false;

    for (let batch = 0; batch < maxBatches && collected.length <= pageLimit; batch++) {
      let q = orderedQuery;
      if (lastDoc) q = q.startAfter(lastDoc);
      const snap = await q.limit(batchSize).get();
      if (snap.empty) {
        exhausted = true;
        break;
      }
      lastDoc = snap.docs[snap.docs.length - 1];

      for (const doc of snap.docs) {
        const item = doc.data() as ItemReport;
        if (params.excludeArchived && item.status === 'archived') continue;
        if (
          searchNeedle &&
          !item.itemName.toLowerCase().includes(searchNeedle) &&
          !item.description.toLowerCase().includes(searchNeedle) &&
          !item.location.areaLabel.toLowerCase().includes(searchNeedle) &&
          !item.category.toLowerCase().includes(searchNeedle)
        ) {
          continue;
        }
        collected.push(item);
        if (collected.length > pageLimit) break;
      }

      if (snap.docs.length < batchSize) {
        exhausted = true;
        break;
      }
    }

    const hasMore = collected.length > pageLimit || !exhausted;
    const pageItems = collected.slice(0, pageLimit);
    const nextCursor =
      hasMore && pageItems.length > 0 ? pageItems[pageItems.length - 1].id : null;

    return {
      items: pageItems,
      hasMore,
      nextCursor,
      total: pageItems.length + (hasMore ? 1 : 0),
    };
  }

  async getPlatformCounts(): Promise<PlatformCounts> {
    const db = this.requireDb();
    const itemsCol = db.collection(COLLECTIONS.items);
    const matchesCol = db.collection(COLLECTIONS.matches);

    const [totalSnap, lostSnap, foundSnap, recoveredSnap, matchesSnap] =
      await Promise.all([
        itemsCol.count().get(),
        itemsCol.where('type', '==', 'lost').count().get(),
        itemsCol.where('type', '==', 'found').count().get(),
        itemsCol.where('status', '==', 'recovered').count().get(),
        matchesCol.count().get(),
      ]);

    return {
      totalReports: totalSnap.data().count,
      lostItems: lostSnap.data().count,
      foundItems: foundSnap.data().count,
      recoveredItems: recoveredSnap.data().count,
      potentialMatches: matchesSnap.data().count,
    };
  }

  async getAdminAnalyticsSummary(): Promise<AdminDashboardStats> {
    const db = this.requireDb();
    const itemsCol = db.collection(COLLECTIONS.items);
    const claimsCol = db.collection(COLLECTIONS.claims);

    const [
      counts,
      pendingClaimsSnap,
      approvedClaimsSnap,
      rejectedClaimsSnap,
      activeSnap,
      underReviewSnap,
      matchedSnap,
      archivedSnap,
      categoryProjectionSnap,
    ] = await Promise.all([
      this.getPlatformCounts(),
      claimsCol.where('status', '==', 'pending').count().get(),
      claimsCol.where('status', '==', 'approved').count().get(),
      claimsCol.where('status', '==', 'rejected').count().get(),
      itemsCol.where('status', '==', 'active').count().get(),
      itemsCol.where('status', '==', 'under_review').count().get(),
      itemsCol.where('status', '==', 'matched').count().get(),
      itemsCol.where('status', '==', 'archived').count().get(),
      // Field projection transfers only 3 short fields instead of descriptions/images/AI blobs
      itemsCol.select('type', 'category', 'status').get(),
    ]);

    const categoryMap = new Map(
      ITEM_CATEGORIES.map((category) => [
        category,
        { category, lost: 0, found: 0, recovered: 0 },
      ])
    );

    for (const doc of categoryProjectionSnap.docs) {
      const data = doc.data() as {
        type?: ItemType;
        category?: ItemCategory;
        status?: ItemStatus;
      };
      const entry = data.category ? categoryMap.get(data.category) : undefined;
      if (!entry) continue;
      if (data.type === 'lost') entry.lost++;
      else if (data.type === 'found') entry.found++;
      if (data.status === 'recovered') entry.recovered++;
    }

    const recoveryRatePercent =
      counts.totalReports > 0
        ? Math.round((counts.recoveredItems / counts.totalReports) * 100)
        : 0;

    return {
      totalReports: counts.totalReports,
      lostItems: counts.lostItems,
      foundItems: counts.foundItems,
      potentialMatches: counts.potentialMatches,
      recoveredItems: counts.recoveredItems,
      pendingClaims: pendingClaimsSnap.data().count,
      approvedClaims: approvedClaimsSnap.data().count,
      rejectedClaims: rejectedClaimsSnap.data().count,
      recoveryRatePercent,
      categoryBreakdown: [...categoryMap.values()],
      statusBreakdown: {
        active: activeSnap.data().count,
        under_review: underReviewSnap.data().count,
        matched: matchedSnap.data().count,
        recovered: counts.recoveredItems,
        archived: archivedSnap.data().count,
      },
    };
  }

  async updateItem(id: string, patch: Partial<ItemReport>): Promise<ItemReport | null> {
    const ref = this.requireDb().collection(COLLECTIONS.items).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const updated = {
      ...(snap.data() as ItemReport),
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await ref.set(updated, { merge: true });
    return updated;
  }

  async deleteItem(id: string): Promise<boolean> {
    const ref = this.requireDb().collection(COLLECTIONS.items).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return false;
    await ref.delete();
    return true;
  }

  async upsertMatch(match: MatchRecord): Promise<MatchRecord> {
    await this.requireDb()
      .collection(COLLECTIONS.matches)
      .doc(match.id)
      .set(match, { merge: true });
    return match;
  }

  async getMatch(id: string): Promise<MatchRecord | null> {
    const snap = await this.requireDb().collection(COLLECTIONS.matches).doc(id).get();
    return snap.exists ? (snap.data() as MatchRecord) : null;
  }

  async listMatchesForUser(userId: string): Promise<MatchRecord[]> {
    const db = this.requireDb();
    const [lostSnap, foundSnap] = await Promise.all([
      db
        .collection(COLLECTIONS.matches)
        .where('lostReporterId', '==', userId)
        .orderBy('score', 'desc')
        .get(),
      db
        .collection(COLLECTIONS.matches)
        .where('foundReporterId', '==', userId)
        .orderBy('score', 'desc')
        .get(),
    ]);

    const map = new Map<string, MatchRecord>();
    for (const doc of [...lostSnap.docs, ...foundSnap.docs]) {
      const m = doc.data() as MatchRecord;
      map.set(m.id, m);
    }
    return [...map.values()].sort((a, b) => b.score - a.score);
  }

  async listAllMatches(limit = 200): Promise<MatchRecord[]> {
    const snap = await this.requireDb()
      .collection(COLLECTIONS.matches)
      .orderBy('score', 'desc')
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as MatchRecord);
  }

  async updateMatchStatus(
    id: string,
    status: MatchRecord['status']
  ): Promise<MatchRecord | null> {
    const ref = this.requireDb().collection(COLLECTIONS.matches).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const updated: MatchRecord = {
      ...(snap.data() as MatchRecord),
      status,
      updatedAt: new Date().toISOString(),
    };
    await ref.set(updated, { merge: true });
    return updated;
  }

  async deleteMatchesForItem(itemId: string): Promise<number> {
    const db = this.requireDb();
    const [lostSnap, foundSnap] = await Promise.all([
      db.collection(COLLECTIONS.matches).where('lostItemId', '==', itemId).get(),
      db.collection(COLLECTIONS.matches).where('foundItemId', '==', itemId).get(),
    ]);
    const refs = new Map<string, FirebaseFirestore.DocumentReference>();
    for (const doc of [...lostSnap.docs, ...foundSnap.docs]) {
      refs.set(doc.id, doc.ref);
    }
    if (refs.size === 0) return 0;
    const batch = db.batch();
    for (const ref of refs.values()) {
      batch.delete(ref);
    }
    await batch.commit();
    return refs.size;
  }

  async createClaim(claim: ClaimRecord): Promise<ClaimRecord> {
    await this.requireDb().collection(COLLECTIONS.claims).doc(claim.id).set(claim);
    return claim;
  }

  async getClaim(id: string): Promise<ClaimRecord | null> {
    const snap = await this.requireDb().collection(COLLECTIONS.claims).doc(id).get();
    return snap.exists ? (snap.data() as ClaimRecord) : null;
  }

  async findExistingClaim(
    claimantId: string,
    foundItemId: string
  ): Promise<ClaimRecord | null> {
    const snap = await this.requireDb()
      .collection(COLLECTIONS.claims)
      .where('claimantId', '==', claimantId)
      .where('foundItemId', '==', foundItemId)
      .limit(5)
      .get();

    const active = snap.docs
      .map((d) => d.data() as ClaimRecord)
      .find((c) => c.status === 'pending' || c.status === 'approved');
    return active ?? null;
  }

  async listClaimsForUser(userId: string): Promise<ClaimRecord[]> {
    const snap = await this.requireDb()
      .collection(COLLECTIONS.claims)
      .where('claimantId', '==', userId)
      .orderBy('createdAt', 'desc')
      .get();
    return snap.docs.map((d) => d.data() as ClaimRecord);
  }

  async listAllClaims(status?: ClaimStatus): Promise<ClaimRecord[]> {
    let query: Query = this.requireDb().collection(COLLECTIONS.claims);
    if (status) query = query.where('status', '==', status);
    query = query.orderBy('createdAt', 'desc');
    const snap = await query.get();
    return snap.docs.map((d) => d.data() as ClaimRecord);
  }

  async updateClaim(
    id: string,
    patch: Partial<ClaimRecord>
  ): Promise<ClaimRecord | null> {
    const ref = this.requireDb().collection(COLLECTIONS.claims).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const updated: ClaimRecord = {
      ...(snap.data() as ClaimRecord),
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await ref.set(updated, { merge: true });
    return updated;
  }

  async createNotification(
    notification: NotificationRecord
  ): Promise<NotificationRecord> {
    await this.requireDb()
      .collection(COLLECTIONS.notifications)
      .doc(notification.id)
      .set(notification);
    return notification;
  }

  async listNotificationsForUser(
    userId: string,
    limit = 50
  ): Promise<NotificationRecord[]> {
    const snap = await this.requireDb()
      .collection(COLLECTIONS.notifications)
      .where('userId', '==', userId)
      .orderBy('createdAt', 'desc')
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as NotificationRecord);
  }

  async markNotificationRead(
    userId: string,
    notificationId: string
  ): Promise<boolean> {
    const ref = this.requireDb()
      .collection(COLLECTIONS.notifications)
      .doc(notificationId);
    const snap = await ref.get();
    if (!snap.exists) return false;
    const data = snap.data() as NotificationRecord;
    if (data.userId !== userId) return false;
    await ref.set({ read: true }, { merge: true });
    return true;
  }

  async markAllNotificationsRead(userId: string): Promise<number> {
    const db = this.requireDb();
    const snap = await db
      .collection(COLLECTIONS.notifications)
      .where('userId', '==', userId)
      .where('read', '==', false)
      .get();
    if (snap.empty) return 0;

    const batch = db.batch();
    for (const doc of snap.docs) {
      batch.set(doc.ref, { read: true }, { merge: true });
    }
    await batch.commit();
    return snap.size;
  }

  async createAuditLog(entry: AuditLogRecord): Promise<AuditLogRecord> {
    await this.requireDb()
      .collection(COLLECTIONS.auditLogs)
      .doc(entry.id)
      .set(entry);
    return entry;
  }

  async listAuditLogs(limit = 100): Promise<AuditLogRecord[]> {
    const snap = await this.requireDb()
      .collection(COLLECTIONS.auditLogs)
      .orderBy('createdAt', 'desc')
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as AuditLogRecord);
  }
}
