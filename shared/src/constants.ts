export const ITEM_CATEGORIES = [
  'Electronics',
  'Wallet & Cards',
  'Keys',
  'Bags & Luggage',
  'Jewelry & Watches',
  'Clothing & Accessories',
  'Documents & IDs',
  'Eyewear',
  'Sports & Outdoors',
  'Other',
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

export const SENSITIVE_CATEGORIES: ReadonlySet<ItemCategory> = new Set<ItemCategory>([
  'Wallet & Cards',
  'Documents & IDs',
  'Electronics',
  'Keys',
  'Jewelry & Watches',
]);

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const AI_VERIFICATION_DISCLAIMER =
  'AI image analysis is assistive only and may contain uncertainties. It never serves as proof of ownership.';

export const MATCH_DISCLAIMER =
  'Potential match only. High similarity scores do not confirm ownership; private verification and administrator review are required.';

export interface MatchingWeights {
  category: number;
  descriptionSimilarity: number;
  imageCharacteristics: number;
  color: number;
  brand: number;
  locationProximity: number;
  timeDifference: number;
}

export const DEFAULT_MATCHING_WEIGHTS: MatchingWeights = {
  category: 0.2,
  descriptionSimilarity: 0.22,
  imageCharacteristics: 0.18,
  color: 0.12,
  brand: 0.1,
  locationProximity: 0.1,
  timeDifference: 0.08,
};
