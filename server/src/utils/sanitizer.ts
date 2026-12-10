import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_SIZE_BYTES,
  type ClaimRecord,
  type ItemReport,
  type PublicItemReport,
  type SanitizedClaimView,
  type UserProfile,
} from '@lost-found/shared';

export interface ValidatedImage {
  buffer: Buffer;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  extension: 'jpg' | 'png' | 'webp';
}

function detectImageSignature(
  buffer: Buffer
): { mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; extension: 'jpg' | 'png' | 'webp' } | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', extension: 'png' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', extension: 'webp' };
  }

  return null;
}

export function validateUploadedImage(
  buffer: Buffer,
  declaredMimeType: string
): ValidatedImage {
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(declaredMimeType as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
    throw new ImageValidationError(
      'Unsupported image format. Only JPEG, PNG, and WebP images are allowed.'
    );
  }

  if (buffer.length === 0) {
    throw new ImageValidationError('Uploaded image file is empty.');
  }

  if (buffer.length > MAX_IMAGE_SIZE_BYTES) {
    throw new ImageValidationError(
      `Image file exceeds the ${MAX_IMAGE_SIZE_BYTES / (1024 * 1024)} MB limit.`
    );
  }

  const detected = detectImageSignature(buffer);
  if (!detected || detected.mimeType !== declaredMimeType) {
    throw new ImageValidationError(
      'File signature does not match a valid JPEG, PNG, or WebP image.'
    );
  }

  return {
    buffer,
    mimeType: detected.mimeType,
    extension: detected.extension,
  };
}

export class ImageValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageValidationError';
  }
}

/**
 * Strips private contact info, sensitive exact locations, and finder-only
 * identifying characteristics from public item responses.
 */
export function toPublicItem(
  item: ItemReport,
  viewer?: Pick<UserProfile, 'uid' | 'role'> | null
): PublicItemReport {
  const isOwnerOrAdmin =
    Boolean(viewer) && (viewer!.role === 'admin' || viewer!.uid === item.reporterId);

  const redactLocation = item.isSensitiveOrValuable && !isOwnerOrAdmin;
  // For found items, hide detailed identifyingCharacteristics from non-owners/non-admins
  // so genuine claimants must prove ownership independently.
  const hideFoundDetails = item.type === 'found' && !isOwnerOrAdmin;

  return {
    id: item.id,
    type: item.type,
    reporterId: item.reporterId,
    reporterName: item.reporterName,
    itemName: item.itemName,
    category: item.category,
    description: item.description,
    identifyingCharacteristics: hideFoundDetails
      ? undefined
      : item.identifyingCharacteristics,
    eventDateTime: item.eventDateTime,
    location: {
      areaLabel: item.location.areaLabel,
      exactSpot: redactLocation ? undefined : item.location.exactSpot,
      locationRedacted: redactLocation,
    },
    contactPreference: item.contactPreference,
    isSensitiveOrValuable: item.isSensitiveOrValuable,
    imageUrl: item.imageUrl ?? null,
    aiAnalysis: item.aiAnalysis ?? null,
    aiAnalysisStatus: item.aiAnalysisStatus,
    status: item.status,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

/**
 * Ensures private verification answers and claimant email are ONLY visible to
 * the claimant themselves or an administrator.
 */
export function toSanitizedClaim(
  claim: ClaimRecord,
  viewer: Pick<UserProfile, 'uid' | 'role'>
): SanitizedClaimView {
  const canViewPrivate =
    viewer.role === 'admin' || viewer.uid === claim.claimantId;

  const base: SanitizedClaimView = {
    id: claim.id,
    matchId: claim.matchId ?? null,
    lostItemId: claim.lostItemId ?? null,
    foundItemId: claim.foundItemId,
    claimantId: claim.claimantId,
    claimantName: claim.claimantName,
    status: claim.status,
    reviewNotes: claim.reviewNotes ?? null,
    reviewedAt: claim.reviewedAt ?? null,
    recoveredAt: claim.recoveredAt ?? null,
    createdAt: claim.createdAt,
    updatedAt: claim.updatedAt,
  };

  if (canViewPrivate) {
    base.privateVerificationDetails = claim.privateVerificationDetails;
    base.ownershipProofNotes = claim.ownershipProofNotes;
    base.contactMessage = claim.contactMessage;
    base.claimantEmail = claim.claimantEmail;
  }

  return base;
}
