import { describe, expect, it, vi } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';
import type {
  ClaimRecord,
  ItemReport,
  MatchRecord,
  NotificationRecord,
} from '@lost-found/shared';
import { FirestoreDataStore } from './firestoreStore';

function makeItem(overrides: Partial<ItemReport> = {}): ItemReport {
  const now = '2026-06-01T10:00:00.000Z';
  return {
    id: overrides.id ?? 'item-1',
    type: overrides.type ?? 'found',
    reporterId: overrides.reporterId ?? 'user-1',
    reporterName: overrides.reporterName ?? 'Alex',
    itemName: overrides.itemName ?? 'Blue Backpack',
    category: overrides.category ?? 'Bags & Luggage',
    description: overrides.description ?? 'Found near Science Hall steps.',
    identifyingCharacteristics: overrides.identifyingCharacteristics ?? 'Keychain tag',
    eventDateTime: now,
    location: { areaLabel: 'Science Hall' },
    contactPreference: 'in_app_only',
    isSensitiveOrValuable: false,
    aiAnalysisStatus: 'skipped',
    searchTokens: ['blue', 'backpack', 'science'],
    status: overrides.status ?? 'active',
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
    ...overrides,
  };
}

interface StoredCollection {
  [id: string]: Record<string, unknown>;
}

function createFakeFirestore(seed: Record<string, StoredCollection> = {}) {
  const collections: Record<string, StoredCollection> = {
    users: { ...(seed.users ?? {}) },
    items: { ...(seed.items ?? {}) },
    matches: { ...(seed.matches ?? {}) },
    claims: { ...(seed.claims ?? {}) },
    notifications: { ...(seed.notifications ?? {}) },
    auditLogs: { ...(seed.auditLogs ?? {}) },
  };

  const makeDocRef = (colName: string, id: string) => ({
    id,
    get: async () => {
      const data = collections[colName]?.[id];
      return {
        id,
        exists: Boolean(data),
        data: () => data,
      };
    },
    set: async (data: Record<string, unknown>, opts?: { merge?: boolean }) => {
      if (!collections[colName]) collections[colName] = {};
      collections[colName][id] = opts?.merge
        ? { ...(collections[colName][id] ?? {}), ...data }
        : { ...data };
    },
    delete: async () => {
      delete collections[colName]?.[id];
    },
  });

  const makeQuery = (
    colName: string,
    filters: Array<{ field: string; op: string; value: unknown }> = [],
    orderField?: string,
    orderDir: 'asc' | 'desc' = 'asc',
    limitNum?: number,
    offsetNum?: number,
    afterId?: string
  ) => {
    const evaluate = () => {
      let rows = Object.entries(collections[colName] ?? {}).map(([id, data]) => ({
        id,
        data,
      }));

      for (const f of filters) {
        rows = rows.filter(({ data }) => {
          const val = data[f.field];
          if (f.op === '==') return val === f.value;
          if (f.op === 'array-contains') {
            return Array.isArray(val) && val.includes(f.value);
          }
          return true;
        });
      }

      if (orderField) {
        rows.sort((a, b) => {
          const av = a.data[orderField] as string | number;
          const bv = b.data[orderField] as string | number;
          if (av === bv) return 0;
          const cmp = av < bv ? -1 : 1;
          return orderDir === 'desc' ? -cmp : cmp;
        });
      }

      if (afterId) {
        const idx = rows.findIndex((r) => r.id === afterId);
        if (idx >= 0) {
          rows = rows.slice(idx + 1);
        }
      }

      if (offsetNum && offsetNum > 0) {
        rows = rows.slice(offsetNum);
      }

      if (typeof limitNum === 'number') {
        rows = rows.slice(0, limitNum);
      }
      return rows;
    };

    const queryObj = {
      where: (field: string, op: string, value: unknown) =>
        makeQuery(
          colName,
          [...filters, { field, op, value }],
          orderField,
          orderDir,
          limitNum,
          offsetNum,
          afterId
        ),
      orderBy: (field: string, dir: 'asc' | 'desc' = 'asc') =>
        makeQuery(colName, filters, field, dir, limitNum, offsetNum, afterId),
      limit: (n: number) =>
        makeQuery(colName, filters, orderField, orderDir, n, offsetNum, afterId),
      offset: (n: number) =>
        makeQuery(colName, filters, orderField, orderDir, limitNum, n, afterId),
      startAfter: (snap: { id: string }) =>
        makeQuery(
          colName,
          filters,
          orderField,
          orderDir,
          limitNum,
          offsetNum,
          snap.id
        ),
      select: () => queryObj,
      count: () => ({
        get: async () => ({
          data: () => ({ count: evaluate().length }),
        }),
      }),
      get: async () => {
        const rows = evaluate();
        return {
          empty: rows.length === 0,
          size: rows.length,
          docs: rows.map((r) => ({
            id: r.id,
            exists: true,
            ref: makeDocRef(colName, r.id),
            data: () => r.data,
          })),
        };
      },
    };
    return queryObj;
  };

  const db = {
    collection: (colName: string) => ({
      ...makeQuery(colName),
      doc: (id: string) => makeDocRef(colName, id),
    }),
    batch: () => {
      const ops: Array<() => Promise<void>> = [];
      return {
        delete: (ref: { delete: () => Promise<void> }) => {
          ops.push(() => ref.delete());
        },
        set: (
          ref: { set: (d: Record<string, unknown>, o?: { merge?: boolean }) => Promise<void> },
          data: Record<string, unknown>,
          opts?: { merge?: boolean }
        ) => {
          ops.push(() => ref.set(data, opts));
        },
        commit: async () => {
          for (const op of ops) {
            await op();
          }
        },
      };
    },
  };

  return { db: db as unknown as Firestore, collections };
}

describe('FirestoreDataStore Unit Branches', () => {
  it('reports unconfigured state and throws explicit error on database calls when db is null', async () => {
    const unconfigured = new FirestoreDataStore(null);
    expect(unconfigured.isConfigured()).toBe(false);
    await expect(unconfigured.getItem('missing')).rejects.toThrow(
      'Firestore is not configured.'
    );
  });

  it('supports server-side cursor pagination, page offset fallback, and bounded search/archive scans', async () => {
    const itemA = makeItem({
      id: 'i-a',
      itemName: 'Silver Laptop',
      status: 'active',
      searchTokens: ['silver', 'laptop'],
      createdAt: '2026-06-01T12:00:00.000Z',
    });
    const itemB = makeItem({
      id: 'i-b',
      itemName: 'Archived Umbrella',
      status: 'archived',
      searchTokens: ['archived', 'umbrella'],
      createdAt: '2026-06-01T11:00:00.000Z',
    });
    const itemC = makeItem({
      id: 'i-c',
      itemName: 'Silver Keys',
      status: 'active',
      searchTokens: ['silver', 'keys'],
      createdAt: '2026-06-01T10:00:00.000Z',
    });

    const { db } = createFakeFirestore({
      items: { 'i-a': { ...itemA }, 'i-b': { ...itemB }, 'i-c': { ...itemC } },
    });
    const store = new FirestoreDataStore(db);
    expect(store.isConfigured()).toBe(true);

    // Fast server-side cursor path
    const page1 = await store.listItemsPaginated({ limit: 1 });
    expect(page1.items.map((i) => i.id)).toEqual(['i-a']);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).toBe('i-a');
    expect(page1.total).toBe(3);

    const page2 = await store.listItemsPaginated({
      limit: 1,
      cursor: page1.nextCursor ?? undefined,
    });
    expect(page2.items.map((i) => i.id)).toEqual(['i-b']);

    // Page offset path
    const page3 = await store.listItemsPaginated({ limit: 1, page: 3 });
    expect(page3.items.map((i) => i.id)).toEqual(['i-c']);
    expect(page3.hasMore).toBe(false);

    // Bounded scan with archive exclusion + keyword searchTokens filter
    const searched = await store.listItemsPaginated({
      limit: 5,
      search: 'Silver',
      excludeArchived: true,
    });
    expect(searched.items.map((i) => i.id)).toEqual(['i-a', 'i-c']);
  });

  it('computes platform counts and admin analytics summary with projections and empty recovery rate', async () => {
    const emptyFake = createFakeFirestore();
    const emptyStore = new FirestoreDataStore(emptyFake.db);
    const emptyStats = await emptyStore.getAdminAnalyticsSummary();
    expect(emptyStats.totalReports).toBe(0);
    expect(emptyStats.recoveryRatePercent).toBe(0);

    const { db } = createFakeFirestore({
      items: {
        '1': { ...makeItem({ id: '1', type: 'lost', category: 'Electronics', status: 'recovered' }) },
        '2': { ...makeItem({ id: '2', type: 'found', category: 'Electronics', status: 'active' }) },
      },
      matches: {
        '1__2': { id: '1__2', lostItemId: '1', foundItemId: '2', score: 88 },
      },
      claims: {
        c1: { id: 'c1', status: 'pending' },
        c2: { id: 'c2', status: 'approved' },
      },
    });
    const store = new FirestoreDataStore(db);
    const analytics = await store.getAdminAnalyticsSummary();
    expect(analytics.totalReports).toBe(2);
    expect(analytics.lostItems).toBe(1);
    expect(analytics.foundItems).toBe(1);
    expect(analytics.recoveredItems).toBe(1);
    expect(analytics.recoveryRatePercent).toBe(50);
    expect(analytics.pendingClaims).toBe(1);
    expect(analytics.approvedClaims).toBe(1);
    const elec = analytics.categoryBreakdown.find((c) => c.category === 'Electronics');
    expect(elec).toEqual({ category: 'Electronics', lost: 1, found: 1, recovered: 1 });
  });

  it('handles item updates/deletes, deduplicated batch match deletes, active claim lookup, and notification ownership', async () => {
    const item = makeItem({ id: 'item-x' });
    const match: MatchRecord = {
      id: 'lost-1__item-x',
      lostItemId: 'item-x',
      foundItemId: 'item-x',
      lostReporterId: 'u1',
      foundReporterId: 'u2',
      score: 82,
      confidenceLevel: 'high',
      matchingCharacteristics: ['Same category'],
      differences: [],
      explanation: 'Strong match',
      disclaimer: 'AI score is not proof of ownership.',
      dimensionScores: {
        category: 1,
        descriptionSimilarity: 0.8,
        imageCharacteristics: 0.8,
        color: 0.8,
        brand: 0.8,
        locationProximity: 0.8,
        timeDifference: 0.8,
      },
      status: 'potential',
      createdAt: '2026-06-01T10:00:00.000Z',
      updatedAt: '2026-06-01T10:00:00.000Z',
    };
    const rejectedClaim: ClaimRecord = {
      id: 'claim-rej',
      foundItemId: 'item-x',
      claimantId: 'u1',
      claimantName: 'User One',
      claimantEmail: 'u1@example.com',
      foundReporterId: 'u2',
      privateVerificationDetails: 'Old attempt',
      status: 'rejected',
      createdAt: '2026-06-01T10:00:00.000Z',
      updatedAt: '2026-06-01T10:00:00.000Z',
    };
    const pendingClaim: ClaimRecord = {
      ...rejectedClaim,
      id: 'claim-pend',
      status: 'pending',
    };
    const notif1: NotificationRecord = {
      id: 'n1',
      userId: 'u1',
      type: 'match_found',
      title: 'Match',
      message: 'Match ready',
      read: false,
      createdAt: '2026-06-01T10:00:00.000Z',
    };

    const { db } = createFakeFirestore({
      items: { 'item-x': { ...item } },
      matches: { [match.id]: { ...match } },
      claims: { [rejectedClaim.id]: { ...rejectedClaim }, [pendingClaim.id]: { ...pendingClaim } },
      notifications: { [notif1.id]: { ...notif1 } },
    });
    const store = new FirestoreDataStore(db);

    expect(await store.updateItem('missing', { status: 'archived' })).toBeNull();
    const updated = await store.updateItem('item-x', { status: 'matched' });
    expect(updated?.status).toBe('matched');

    const activeClaim = await store.findExistingClaim('u1', 'item-x');
    expect(activeClaim?.id).toBe('claim-pend');

    // Notification read rejects wrong owner and succeeds for owner
    expect(await store.markNotificationRead('other-user', 'n1')).toBe(false);
    expect(await store.markAllNotificationsRead('u1')).toBe(1);
    expect(await store.markAllNotificationsRead('u1')).toBe(0);

    // Deduplicated batched match cleanup even when a match references item-x in both queries
    const removedMatches = await store.deleteMatchesForItem('item-x');
    expect(removedMatches).toBe(1);

    expect(await store.deleteItem('item-x')).toBe(true);
    expect(await store.deleteItem('item-x')).toBe(false);
    vi.restoreAllMocks();
  });

  it('covers user profiles, listing filters, match queries, claims CRUD, notifications, and audit logs', async () => {
    const { db } = createFakeFirestore();
    const store = new FirestoreDataStore(db);
    const now = '2026-06-02T10:00:00.000Z';

    // Users CRUD + admin query
    expect(await store.getUser('missing-user')).toBeNull();
    await store.upsertUser({
      uid: 'u1',
      email: 'u1@example.com',
      displayName: 'User One',
      role: 'user',
      createdAt: now,
      updatedAt: now,
    });
    await store.upsertUser({
      uid: 'u-admin',
      email: 'admin@example.com',
      displayName: 'Admin',
      role: 'admin',
      createdAt: now,
      updatedAt: now,
    });
    expect((await store.getUser('u1'))?.displayName).toBe('User One');
    expect((await store.listAdminUsers()).map((u) => u.uid)).toEqual(['u-admin']);

    // Items create / get / filter list
    const lost = makeItem({ id: 'lost-1', type: 'lost', reporterId: 'u1', status: 'active' });
    const found = makeItem({ id: 'found-1', type: 'found', reporterId: 'u2', status: 'active' });
    await store.createItem(lost);
    await store.createItem(found);
    expect(await store.getItem('missing')).toBeNull();
    expect((await store.getItem('lost-1'))?.id).toBe('lost-1');
    expect((await store.listItems({ type: 'lost', limit: 5 })).map((i) => i.id)).toEqual([
      'lost-1',
    ]);

    // Matches upsert, deduplicated user list, status update, missing match & empty delete
    const baseBreakdown = {
      category: 1,
      descriptionSimilarity: 0.9,
      imageCharacteristics: 0.9,
      color: 1,
      brand: 1,
      locationProximity: 0.8,
      timeDifference: 0.9,
    };
    await store.upsertMatch({
      id: 'lost-1__found-1',
      lostItemId: 'lost-1',
      foundItemId: 'found-1',
      lostReporterId: 'u1',
      foundReporterId: 'u1', // same reporter exercises deduplication map
      score: 90,
      confidenceLevel: 'high',
      matchingCharacteristics: ['Category'],
      differences: [],
      explanation: 'High score',
      disclaimer: 'Not proof',
      dimensionScores: baseBreakdown,
      status: 'potential',
      createdAt: now,
      updatedAt: now,
    });
    expect(await store.getMatch('missing-match')).toBeNull();
    expect((await store.getMatch('lost-1__found-1'))?.score).toBe(90);
    expect(await store.listMatchesForUser('u1')).toHaveLength(1);
    expect(await store.listAllMatches(10)).toHaveLength(1);
    expect(await store.updateMatchStatus('missing-match', 'approved')).toBeNull();
    expect((await store.updateMatchStatus('lost-1__found-1', 'approved'))?.status).toBe(
      'approved'
    );
    expect(await store.deleteMatchesForItem('unmatched-item')).toBe(0);

    // Claims create, get, filter, update
    await store.createClaim({
      id: 'claim-1',
      foundItemId: 'found-1',
      claimantId: 'u1',
      claimantName: 'User One',
      claimantEmail: 'u1@example.com',
      foundReporterId: 'u2',
      privateVerificationDetails: 'Engraved initials A.B.',
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
    expect(await store.getClaim('missing-claim')).toBeNull();
    expect((await store.getClaim('claim-1'))?.status).toBe('pending');
    expect(await store.listClaimsForUser('u1')).toHaveLength(1);
    expect(await store.listAllClaims('pending')).toHaveLength(1);
    expect(await store.listAllClaims()).toHaveLength(1);
    expect(await store.updateClaim('missing-claim', { status: 'approved' })).toBeNull();
    expect((await store.updateClaim('claim-1', { status: 'approved' }))?.status).toBe(
      'approved'
    );

    // Notifications & Audit logs
    await store.createNotification({
      id: 'notif-1',
      userId: 'u1',
      type: 'claim_approved',
      title: 'Claim Approved',
      message: 'Verified.',
      read: false,
      createdAt: now,
    });
    expect(await store.listNotificationsForUser('u1')).toHaveLength(1);
    expect(await store.markNotificationRead('u1', 'missing-notif')).toBe(false);
    expect(await store.markNotificationRead('u1', 'notif-1')).toBe(true);

    await store.createAuditLog({
      id: 'audit-1',
      actorId: 'u-admin',
      actorEmail: 'admin@example.com',
      actorRole: 'admin',
      action: 'claim_approved',
      targetType: 'claim',
      targetId: 'claim-1',
      details: { note: 'Verified' },
      createdAt: now,
    });
    expect((await store.listAuditLogs(10)).map((l) => l.id)).toEqual(['audit-1']);
  });
});
