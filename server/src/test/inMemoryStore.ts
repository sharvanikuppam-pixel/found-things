import {
  ITEM_CATEGORIES,
  type AdminDashboardStats,
  type AuditLogRecord,
  type ClaimRecord,
  type ClaimStatus,
  type ItemReport,
  type ItemStatus,
  type MatchRecord,
  type NotificationRecord,
  type UserProfile,
} from '@lost-found/shared';
import type {
  DataStore,
  ItemFilter,
  PaginatedItemQuery,
  PaginatedItemResult,
  PlatformCounts,
} from '../repositories/interfaces';

export class InMemoryDataStore implements DataStore {
  users = new Map<string, UserProfile>();
  items = new Map<string, ItemReport>();
  matches = new Map<string, MatchRecord>();
  claims = new Map<string, ClaimRecord>();
  notifications = new Map<string, NotificationRecord>();
  auditLogs: AuditLogRecord[] = [];

  isConfigured(): boolean {
    return true;
  }

  async getUser(uid: string): Promise<UserProfile | null> {
    return this.users.get(uid) ?? null;
  }

  async upsertUser(profile: UserProfile): Promise<UserProfile> {
    this.users.set(profile.uid, { ...profile });
    return profile;
  }

  async listAdminUsers(): Promise<UserProfile[]> {
    return [...this.users.values()].filter((u) => u.role === 'admin');
  }

  async createItem(item: ItemReport): Promise<ItemReport> {
    this.items.set(item.id, structuredClone(item));
    return item;
  }

  async getItem(id: string): Promise<ItemReport | null> {
    const found = this.items.get(id);
    return found ? structuredClone(found) : null;
  }

  async listItems(filter: ItemFilter = {}): Promise<ItemReport[]> {
    let list = [...this.items.values()];
    if (filter.type) list = list.filter((i) => i.type === filter.type);
    if (filter.category) list = list.filter((i) => i.category === filter.category);
    if (filter.status) list = list.filter((i) => i.status === filter.status);
    if (filter.reporterId) list = list.filter((i) => i.reporterId === filter.reporterId);
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (filter.limit) list = list.slice(0, filter.limit);
    return list.map((i) => structuredClone(i));
  }

  async listItemsPaginated(query: PaginatedItemQuery): Promise<PaginatedItemResult> {
    let list = await this.listItems({
      type: query.type,
      category: query.category,
      status: query.status,
      reporterId: query.reporterId,
    });

    if (query.excludeArchived) {
      list = list.filter((i) => i.status !== 'archived');
    }

    if (query.search) {
      const needle = query.search.trim().toLowerCase();
      list = list.filter(
        (item) =>
          item.itemName.toLowerCase().includes(needle) ||
          item.description.toLowerCase().includes(needle) ||
          item.location.areaLabel.toLowerCase().includes(needle) ||
          item.category.toLowerCase().includes(needle)
      );
    }

    const total = list.length;
    const limit = Math.max(1, Math.min(100, query.limit));
    let startIdx = 0;

    if (query.cursor) {
      const idx = list.findIndex((i) => i.id === query.cursor);
      startIdx = idx >= 0 ? idx + 1 : 0;
    } else if (query.page && query.page > 1) {
      startIdx = (query.page - 1) * limit;
    }

    const pageItems = list.slice(startIdx, startIdx + limit);
    const hasMore = startIdx + pageItems.length < total;
    const nextCursor =
      hasMore && pageItems.length > 0 ? pageItems[pageItems.length - 1].id : null;

    return {
      items: pageItems,
      hasMore,
      nextCursor,
      total,
    };
  }

  async getPlatformCounts(): Promise<PlatformCounts> {
    const items = [...this.items.values()];
    return {
      totalReports: items.length,
      lostItems: items.filter((i) => i.type === 'lost').length,
      foundItems: items.filter((i) => i.type === 'found').length,
      recoveredItems: items.filter((i) => i.status === 'recovered').length,
      potentialMatches: this.matches.size,
    };
  }

  async getAdminAnalyticsSummary(): Promise<AdminDashboardStats> {
    const items = [...this.items.values()];
    const claims = [...this.claims.values()];
    const counts = await this.getPlatformCounts();

    const statusBreakdown: Record<ItemStatus, number> = {
      active: 0,
      under_review: 0,
      matched: 0,
      recovered: 0,
      archived: 0,
    };
    for (const item of items) {
      statusBreakdown[item.status] = (statusBreakdown[item.status] || 0) + 1;
    }

    const categoryMap = new Map(
      ITEM_CATEGORIES.map((category) => [
        category,
        { category, lost: 0, found: 0, recovered: 0 },
      ])
    );
    for (const item of items) {
      const entry = categoryMap.get(item.category);
      if (!entry) continue;
      if (item.type === 'lost') entry.lost++;
      else entry.found++;
      if (item.status === 'recovered') entry.recovered++;
    }

    return {
      ...counts,
      pendingClaims: claims.filter((c) => c.status === 'pending').length,
      approvedClaims: claims.filter((c) => c.status === 'approved').length,
      rejectedClaims: claims.filter((c) => c.status === 'rejected').length,
      recoveryRatePercent:
        counts.totalReports > 0
          ? Math.round((counts.recoveredItems / counts.totalReports) * 100)
          : 0,
      categoryBreakdown: [...categoryMap.values()],
      statusBreakdown,
    };
  }

  async updateItem(id: string, patch: Partial<ItemReport>): Promise<ItemReport | null> {
    const existing = this.items.get(id);
    if (!existing) return null;
    const updated: ItemReport = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.items.set(id, updated);
    return structuredClone(updated);
  }

  async deleteItem(id: string): Promise<boolean> {
    return this.items.delete(id);
  }

  async upsertMatch(match: MatchRecord): Promise<MatchRecord> {
    this.matches.set(match.id, structuredClone(match));
    return match;
  }

  async getMatch(id: string): Promise<MatchRecord | null> {
    const m = this.matches.get(id);
    return m ? structuredClone(m) : null;
  }

  async listMatchesForUser(userId: string): Promise<MatchRecord[]> {
    return [...this.matches.values()]
      .filter((m) => m.lostReporterId === userId || m.foundReporterId === userId)
      .sort((a, b) => b.score - a.score)
      .map((m) => structuredClone(m));
  }

  async listAllMatches(limit = 200): Promise<MatchRecord[]> {
    return [...this.matches.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((m) => structuredClone(m));
  }

  async updateMatchStatus(
    id: string,
    status: MatchRecord['status']
  ): Promise<MatchRecord | null> {
    const existing = this.matches.get(id);
    if (!existing) return null;
    const updated: MatchRecord = {
      ...existing,
      status,
      updatedAt: new Date().toISOString(),
    };
    this.matches.set(id, updated);
    return structuredClone(updated);
  }

  async deleteMatchesForItem(itemId: string): Promise<number> {
    let deleted = 0;
    for (const [id, m] of this.matches.entries()) {
      if (m.lostItemId === itemId || m.foundItemId === itemId) {
        this.matches.delete(id);
        deleted++;
      }
    }
    return deleted;
  }

  async createClaim(claim: ClaimRecord): Promise<ClaimRecord> {
    this.claims.set(claim.id, structuredClone(claim));
    return claim;
  }

  async getClaim(id: string): Promise<ClaimRecord | null> {
    const c = this.claims.get(id);
    return c ? structuredClone(c) : null;
  }

  async findExistingClaim(
    claimantId: string,
    foundItemId: string
  ): Promise<ClaimRecord | null> {
    const active = [...this.claims.values()].find(
      (c) =>
        c.claimantId === claimantId &&
        c.foundItemId === foundItemId &&
        (c.status === 'pending' || c.status === 'approved')
    );
    return active ? structuredClone(active) : null;
  }

  async listClaimsForUser(userId: string): Promise<ClaimRecord[]> {
    return [...this.claims.values()]
      .filter((c) => c.claimantId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((c) => structuredClone(c));
  }

  async listAllClaims(status?: ClaimStatus): Promise<ClaimRecord[]> {
    let list = [...this.claims.values()];
    if (status) list = list.filter((c) => c.status === status);
    return list
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((c) => structuredClone(c));
  }

  async updateClaim(
    id: string,
    patch: Partial<ClaimRecord>
  ): Promise<ClaimRecord | null> {
    const existing = this.claims.get(id);
    if (!existing) return null;
    const updated: ClaimRecord = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.claims.set(id, updated);
    return structuredClone(updated);
  }

  async createNotification(
    notification: NotificationRecord
  ): Promise<NotificationRecord> {
    this.notifications.set(notification.id, structuredClone(notification));
    return notification;
  }

  async listNotificationsForUser(
    userId: string,
    limit = 50
  ): Promise<NotificationRecord[]> {
    return [...this.notifications.values()]
      .filter((n) => n.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
      .map((n) => structuredClone(n));
  }

  async markNotificationRead(
    userId: string,
    notificationId: string
  ): Promise<boolean> {
    const n = this.notifications.get(notificationId);
    if (!n || n.userId !== userId) return false;
    this.notifications.set(notificationId, { ...n, read: true });
    return true;
  }

  async markAllNotificationsRead(userId: string): Promise<number> {
    let count = 0;
    for (const [id, n] of this.notifications.entries()) {
      if (n.userId === userId && !n.read) {
        this.notifications.set(id, { ...n, read: true });
        count++;
      }
    }
    return count;
  }

  async createAuditLog(entry: AuditLogRecord): Promise<AuditLogRecord> {
    this.auditLogs.unshift(structuredClone(entry));
    return entry;
  }

  async listAuditLogs(limit = 100): Promise<AuditLogRecord[]> {
    return this.auditLogs.slice(0, limit).map((l) => structuredClone(l));
  }
}
