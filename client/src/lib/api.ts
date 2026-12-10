import type {
  AdminDashboardStats,
  AgentWorkflowStep,
  AiImageAnalysis,
  AuditLogRecord,
  ClaimStatus,
  EnrichedMatchView,
  ItemReport,
  ItemStatus,
  MatchingWeights,
  NotificationRecord,
  PaginationMeta,
  PublicItemReport,
  PublicPlatformStats,
  SanitizedClaimView,
  UserProfile,
} from '@lost-found/shared';
import { auth } from './firebase';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth?.currentUser;
  if (!user) return {};
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  requireToken = false
): Promise<T> {
  const authHeaders = await getAuthHeaders();
  if (requireToken && !authHeaders.Authorization) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Please sign in to continue.');
  }

  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...authHeaders,
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string> | undefined),
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const text = await res.text();
  const parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};

  if (!res.ok) {
    const errObj = parsed.error as { code?: string; message?: string } | undefined;
    throw new ApiError(
      res.status,
      errObj?.code || 'REQUEST_FAILED',
      errObj?.message || `Request failed with status ${res.status}`
    );
  }

  return parsed as T;
}

export const api = {
  getPublicStats: () => requestJson<{ stats: PublicPlatformStats }>('/api/stats/public'),

  getMe: () => requestJson<{ user: UserProfile }>('/api/auth/me', {}, true),

  updateProfile: (displayName: string) =>
    requestJson<{ user: UserProfile }>(
      '/api/auth/me',
      { method: 'PATCH', body: JSON.stringify({ displayName }) },
      true
    ),

  listItems: (params?: {
    type?: 'lost' | 'found';
    category?: string;
    status?: string;
    search?: string;
    mine?: boolean;
    cursor?: string;
    page?: number;
    limit?: number;
  }) => {
    const search = new URLSearchParams();
    if (params?.type) search.set('type', params.type);
    if (params?.category) search.set('category', params.category);
    if (params?.status) search.set('status', params.status);
    if (params?.search) search.set('search', params.search);
    if (params?.mine) search.set('mine', 'true');
    if (params?.cursor) search.set('cursor', params.cursor);
    if (params?.page) search.set('page', String(params.page));
    if (params?.limit) search.set('limit', String(params.limit));
    const qs = search.toString();
    return requestJson<{ items: PublicItemReport[]; pagination: PaginationMeta }>(
      `/api/items${qs ? `?${qs}` : ''}`,
      {},
      Boolean(params?.mine)
    );
  },

  getItem: (id: string) => requestJson<{ item: PublicItemReport }>(`/api/items/${id}`),

  analyzeImage: (file: File, context?: { itemName?: string; description?: string }) => {
    const form = new FormData();
    form.append('image', file);
    if (context?.itemName) form.append('itemName', context.itemName);
    if (context?.description) form.append('description', context.description);
    return requestJson<{
      status: 'completed' | 'unavailable' | 'failed';
      analysis: AiImageAnalysis | null;
      message?: string;
    }>('/api/ai/analyze-image', { method: 'POST', body: form }, true);
  },

  createItem: (payload: Record<string, unknown>, imageFile?: File | null) => {
    if (imageFile) {
      const form = new FormData();
      form.append('payload', JSON.stringify(payload));
      form.append('image', imageFile);
      return requestJson<{
        item: PublicItemReport;
        matchesCreated: EnrichedMatchView[];
        workflowTrace?: AgentWorkflowStep[];
      }>('/api/items', { method: 'POST', body: form }, true);
    }

    return requestJson<{
      item: PublicItemReport;
      matchesCreated: EnrichedMatchView[];
      workflowTrace?: AgentWorkflowStep[];
    }>('/api/items', { method: 'POST', body: JSON.stringify(payload) }, true);
  },

  updateItemStatus: (id: string, status: ItemStatus) =>
    requestJson<{ item: PublicItemReport }>(
      `/api/items/${id}`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      true
    ),

  listMatches: () =>
    requestJson<{ matches: EnrichedMatchView[] }>('/api/matches', {}, true),

  evaluateMatches: (itemId: string, weights?: MatchingWeights) =>
    requestJson<{ matches: EnrichedMatchView[] }>(
      '/api/matches/evaluate',
      { method: 'POST', body: JSON.stringify({ itemId, weights }) },
      true
    ),

  submitClaim: (payload: {
    foundItemId: string;
    lostItemId?: string;
    matchId?: string;
    privateVerificationDetails: string;
    ownershipProofNotes?: string;
    contactMessage?: string;
  }) =>
    requestJson<{ claim: SanitizedClaimView }>(
      '/api/claims',
      { method: 'POST', body: JSON.stringify(payload) },
      true
    ),

  listMyClaims: () =>
    requestJson<{ claims: SanitizedClaimView[] }>('/api/claims/mine', {}, true),

  listNotifications: () =>
    requestJson<{ notifications: NotificationRecord[]; unreadCount: number }>(
      '/api/notifications',
      {},
      true
    ),

  markNotificationRead: (id: string) =>
    requestJson<{ success: boolean }>(
      `/api/notifications/${id}/read`,
      { method: 'PATCH' },
      true
    ),

  markAllNotificationsRead: () =>
    requestJson<{ markedRead: number }>(
      '/api/notifications/read-all',
      { method: 'POST' },
      true
    ),

  // Admin endpoints
  getAdminAnalytics: () =>
    requestJson<{ analytics: AdminDashboardStats }>('/api/admin/analytics', {}, true),

  getAdminItems: () =>
    requestJson<{ items: ItemReport[] }>('/api/admin/items', {}, true),

  adminUpdateItem: (
    id: string,
    patch: { status: ItemStatus; isSensitiveOrValuable?: boolean }
  ) =>
    requestJson<{ item: ItemReport }>(
      `/api/admin/items/${id}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      true
    ),

  adminDeleteItem: (id: string) =>
    requestJson<{ success: boolean }>(
      `/api/admin/items/${id}`,
      { method: 'DELETE' },
      true
    ),

  getAdminClaims: (status?: ClaimStatus) =>
    requestJson<{
      claims: Array<{
        claim: SanitizedClaimView;
        foundItem: PublicItemReport | null;
        lostItem: PublicItemReport | null;
        foundItemPrivateCharacteristics: string | null;
      }>;
    }>(`/api/admin/claims${status ? `?status=${status}` : ''}`, {}, true),

  reviewClaim: (
    claimId: string,
    decision: 'approved' | 'rejected' | 'recovered',
    reviewNotes: string
  ) =>
    requestJson<{ claim: SanitizedClaimView }>(
      `/api/admin/claims/${claimId}/review`,
      { method: 'PATCH', body: JSON.stringify({ decision, reviewNotes }) },
      true
    ),

  getAdminMatches: () =>
    requestJson<{ matches: EnrichedMatchView[] }>('/api/admin/matches', {}, true),

  getAuditLogs: () =>
    requestJson<{ logs: AuditLogRecord[] }>('/api/admin/audit-logs', {}, true),
};
