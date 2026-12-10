import type { ItemCategory } from './constants';

export type UserRole = 'user' | 'admin';

export type ItemType = 'lost' | 'found';

export type ContactPreference = 'in_app_only' | 'email' | 'phone';

export type ItemStatus =
  | 'active'
  | 'under_review'
  | 'matched'
  | 'recovered'
  | 'archived';

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export type ClaimStatus = 'pending' | 'approved' | 'rejected' | 'recovered';

export type NotificationType =
  | 'match_found'
  | 'claim_submitted'
  | 'claim_approved'
  | 'claim_rejected'
  | 'item_recovered';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface AiImageAnalysis {
  probableCategory: ItemCategory;
  objectLabel: string;
  colors: string[];
  shape: string;
  brand: string | null;
  distinctiveFeatures: string[];
  condition: string | null;
  confidence: ConfidenceLevel;
  uncertaintyNotes: string;
  structuredSummary: string;
  analyzedAt: string;
  model: string;
  disclaimer: string;
}

export interface ItemLocation {
  areaLabel: string;
  exactSpot?: string;
  latitude?: number | null;
  longitude?: number | null;
}

export interface ItemReport {
  id: string;
  type: ItemType;
  reporterId: string;
  reporterName: string;
  itemName: string;
  category: ItemCategory;
  description: string;
  identifyingCharacteristics: string;
  eventDateTime: string; // ISO-8601 timestamp of when lost or found
  location: ItemLocation;
  contactPreference: ContactPreference;
  contactValue?: string;
  isSensitiveOrValuable: boolean;
  imageUrl?: string | null;
  imageStoragePath?: string | null;
  aiAnalysis?: AiImageAnalysis | null;
  aiAnalysisStatus: 'completed' | 'skipped' | 'unavailable' | 'failed';
  searchTokens?: string[];
  status: ItemStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PublicItemReport {
  id: string;
  type: ItemType;
  reporterId: string;
  reporterName: string;
  itemName: string;
  category: ItemCategory;
  description: string;
  // Identifying characteristics hidden on found sensitive items or generalized
  identifyingCharacteristics?: string;
  eventDateTime: string;
  location: {
    areaLabel: string;
    exactSpot?: string; // Omitted for sensitive/valuable items unless owner/admin
    locationRedacted?: boolean;
  };
  contactPreference: ContactPreference;
  // contactValue is NEVER exposed publicly
  isSensitiveOrValuable: boolean;
  imageUrl?: string | null;
  aiAnalysis?: AiImageAnalysis | null;
  aiAnalysisStatus: 'completed' | 'skipped' | 'unavailable' | 'failed';
  searchTokens?: string[];
  status: ItemStatus;
  createdAt: string;
  updatedAt: string;
}

export interface MatchDimensionScores {
  category: number; // 0-1
  descriptionSimilarity: number; // 0-1
  imageCharacteristics: number; // 0-1
  color: number; // 0-1
  brand: number; // 0-1
  locationProximity: number; // 0-1
  timeDifference: number; // 0-1
}

export interface MatchEvaluation {
  score: number; // Normalized 0-100
  confidenceLevel: ConfidenceLevel;
  dimensionScores: MatchDimensionScores;
  matchingCharacteristics: string[];
  differences: string[];
  explanation: string;
  disclaimer: string;
}

export interface MatchRecord extends MatchEvaluation {
  id: string;
  lostItemId: string;
  foundItemId: string;
  lostReporterId: string;
  foundReporterId: string;
  status: 'potential' | 'claim_pending' | 'approved' | 'rejected' | 'recovered';
  createdAt: string;
  updatedAt: string;
}

export interface EnrichedMatchView {
  match: MatchRecord;
  lostItem: PublicItemReport;
  foundItem: PublicItemReport;
}

export interface ClaimRecord {
  id: string;
  matchId?: string | null;
  lostItemId?: string | null;
  foundItemId: string;
  claimantId: string;
  claimantName: string;
  claimantEmail: string;
  foundReporterId: string;
  privateVerificationDetails: string;
  ownershipProofNotes?: string;
  contactMessage?: string;
  status: ClaimStatus;
  reviewedBy?: string | null;
  reviewNotes?: string | null;
  reviewedAt?: string | null;
  recoveredAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SanitizedClaimView {
  id: string;
  matchId?: string | null;
  lostItemId?: string | null;
  foundItemId: string;
  foundItemSummary?: {
    itemName: string;
    category: ItemCategory;
    areaLabel: string;
    status: ItemStatus;
  } | null;
  claimantId: string;
  claimantName: string;
  status: ClaimStatus;
  reviewNotes?: string | null;
  reviewedAt?: string | null;
  recoveredAt?: string | null;
  createdAt: string;
  updatedAt: string;
  // Included ONLY for the claimant themselves or an admin
  privateVerificationDetails?: string;
  ownershipProofNotes?: string;
  contactMessage?: string;
  claimantEmail?: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedItemId?: string | null;
  relatedMatchId?: string | null;
  relatedClaimId?: string | null;
  read: boolean;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorId: string;
  actorEmail?: string;
  actorRole: UserRole | 'system';
  action: string;
  targetType: 'item' | 'match' | 'claim' | 'user' | 'ai';
  targetId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
  nextCursor?: string | null;
}

export interface AgentWorkflowStep {
  agent:
    | 'ImageAnalysisAgent'
    | 'ItemClassificationAgent'
    | 'MatchingAgent'
    | 'OwnershipVerificationWorkflow'
    | 'NotificationAgent';
  status: 'completed' | 'skipped' | 'unavailable' | 'failed';
  summary: string;
}

export interface PublicPlatformStats {
  totalReports: number;
  lostItems: number;
  foundItems: number;
  potentialMatches: number;
  recoveredItems: number;
}

export interface AdminDashboardStats extends PublicPlatformStats {
  pendingClaims: number;
  approvedClaims: number;
  rejectedClaims: number;
  recoveryRatePercent: number;
  categoryBreakdown: Array<{ category: ItemCategory; lost: number; found: number; recovered: number }>;
  statusBreakdown: Record<ItemStatus, number>;
}
