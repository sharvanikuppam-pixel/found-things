import type {
  AdminDashboardStats,
  AuditLogRecord,
  ClaimRecord,
  ClaimStatus,
  ItemCategory,
  ItemReport,
  ItemStatus,
  ItemType,
  MatchRecord,
  NotificationRecord,
  UserProfile,
} from '@lost-found/shared';

export interface ItemFilter {
  type?: ItemType;
  category?: ItemCategory;
  status?: ItemStatus;
  reporterId?: string;
  limit?: number;
}

export interface PaginatedItemQuery extends ItemFilter {
  limit: number;
  cursor?: string;
  page?: number;
  excludeArchived?: boolean;
  search?: string;
}

export interface PaginatedItemResult {
  items: ItemReport[];
  hasMore: boolean;
  nextCursor: string | null;
  total: number;
}

export interface PlatformCounts {
  totalReports: number;
  lostItems: number;
  foundItems: number;
  recoveredItems: number;
  potentialMatches: number;
}

export interface DataStore {
  isConfigured(): boolean;

  // Users
  getUser(uid: string): Promise<UserProfile | null>;
  upsertUser(profile: UserProfile): Promise<UserProfile>;
  listAdminUsers(): Promise<UserProfile[]>;

  // Items
  createItem(item: ItemReport): Promise<ItemReport>;
  getItem(id: string): Promise<ItemReport | null>;
  listItems(filter?: ItemFilter): Promise<ItemReport[]>;
  listItemsPaginated(query: PaginatedItemQuery): Promise<PaginatedItemResult>;
  getPlatformCounts(): Promise<PlatformCounts>;
  getAdminAnalyticsSummary(): Promise<AdminDashboardStats>;
  updateItem(id: string, patch: Partial<ItemReport>): Promise<ItemReport | null>;
  deleteItem(id: string): Promise<boolean>;

  // Matches
  upsertMatch(match: MatchRecord): Promise<MatchRecord>;
  getMatch(id: string): Promise<MatchRecord | null>;
  listMatchesForUser(userId: string): Promise<MatchRecord[]>;
  listAllMatches(limit?: number): Promise<MatchRecord[]>;
  updateMatchStatus(
    id: string,
    status: MatchRecord['status']
  ): Promise<MatchRecord | null>;
  deleteMatchesForItem(itemId: string): Promise<number>;

  // Claims
  createClaim(claim: ClaimRecord): Promise<ClaimRecord>;
  getClaim(id: string): Promise<ClaimRecord | null>;
  findExistingClaim(claimantId: string, foundItemId: string): Promise<ClaimRecord | null>;
  listClaimsForUser(userId: string): Promise<ClaimRecord[]>;
  listAllClaims(status?: ClaimStatus): Promise<ClaimRecord[]>;
  updateClaim(id: string, patch: Partial<ClaimRecord>): Promise<ClaimRecord | null>;

  // Notifications
  createNotification(notification: NotificationRecord): Promise<NotificationRecord>;
  listNotificationsForUser(userId: string, limit?: number): Promise<NotificationRecord[]>;
  markNotificationRead(userId: string, notificationId: string): Promise<boolean>;
  markAllNotificationsRead(userId: string): Promise<number>;

  // Audit Logs
  createAuditLog(entry: AuditLogRecord): Promise<AuditLogRecord>;
  listAuditLogs(limit?: number): Promise<AuditLogRecord[]>;
}
