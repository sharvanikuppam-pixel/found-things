import { z } from 'zod';
import { ITEM_CATEGORIES, DEFAULT_MATCHING_WEIGHTS } from './constants';

/**
 * Strips HTML tags and ASCII control characters (except newlines/tabs)
 * and trims surrounding whitespace to prevent stored XSS and malformed payloads.
 */
export function sanitizeText(input: string): string {
  const withoutControlChars = Array.from(input)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      if (code === 0x09 || code === 0x0a || code === 0x0d) return true;
      return code >= 0x20 && code !== 0x7f;
    })
    .join('');
  return withoutControlChars.replace(/<[^>]*>/g, '').trim();
}

const sanitizedString = (min: number, max: number) =>
  z
    .string()
    .transform(sanitizeText)
    .pipe(z.string().min(min).max(max));

const optionalSanitizedString = (max: number) =>
  z
    .string()
    .optional()
    .transform((val) => (val === undefined ? undefined : sanitizeText(val)))
    .pipe(z.string().max(max).optional());

export const idParamSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{1,128}$/, 'Invalid resource identifier format.');

export const itemListQuerySchema = z.object({
  type: z.enum(['lost', 'found']).optional(),
  category: z.enum(ITEM_CATEGORIES).optional(),
  status: z
    .enum(['active', 'under_review', 'matched', 'recovered', 'archived'])
    .optional(),
  search: z
    .string()
    .max(120)
    .optional()
    .transform((v) => (v ? sanitizeText(v) : undefined)),
  mine: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  cursor: z.string().trim().max(128).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(12),
});

export const adminClaimQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'recovered']).optional(),
});

export const itemLocationSchema = z
  .object({
    areaLabel: sanitizedString(2, 160),
    exactSpot: optionalSanitizedString(200),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
  })
  .refine(
    (loc) =>
      (loc.latitude == null && loc.longitude == null) ||
      (loc.latitude != null && loc.longitude != null),
    {
      message: 'Both latitude and longitude must be provided together.',
    }
  );

export const createItemSchema = z
  .object({
    type: z.enum(['lost', 'found']),
    itemName: sanitizedString(2, 120),
    category: z.enum(ITEM_CATEGORIES),
    description: sanitizedString(10, 2000),
    identifyingCharacteristics: sanitizedString(3, 1000),
    eventDateTime: z
      .string()
      .refine((val) => !Number.isNaN(Date.parse(val)), {
        message: 'Must be a valid ISO date/time string.',
      }),
    location: itemLocationSchema,
    contactPreference: z.enum(['in_app_only', 'email', 'phone']),
    contactValue: optionalSanitizedString(160),
    isSensitiveOrValuable: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (
      (data.contactPreference === 'email' || data.contactPreference === 'phone') &&
      (!data.contactValue || data.contactValue.length < 3)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['contactValue'],
        message: 'Contact value is required when email or phone preference is selected.',
      });
    }
    if (data.contactPreference === 'email' && data.contactValue) {
      const emailCheck = z.string().email().safeParse(data.contactValue);
      if (!emailCheck.success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['contactValue'],
          message: 'Please provide a valid contact email address.',
        });
      }
    }
  });

export const updateItemStatusSchema = z.object({
  status: z.enum(['active', 'under_review', 'matched', 'recovered', 'archived']),
  isSensitiveOrValuable: z.boolean().optional(),
});

export const aiAnalysisResponseSchema = z.object({
  probableCategory: z.enum(ITEM_CATEGORIES),
  objectLabel: sanitizedString(2, 120),
  colors: z.array(sanitizedString(1, 40)).max(8),
  shape: sanitizedString(2, 100),
  brand: z
    .string()
    .nullable()
    .transform((val) => {
      if (!val) return null;
      const cleaned = sanitizeText(val);
      return cleaned.length === 0 || cleaned.toLowerCase() === 'unknown' ? null : cleaned;
    }),
  distinctiveFeatures: z.array(sanitizedString(2, 160)).max(12),
  condition: z
    .string()
    .nullable()
    .transform((val) => (val ? sanitizeText(val) || null : null)),
  confidence: z.enum(['high', 'medium', 'low']),
  uncertaintyNotes: sanitizedString(2, 500),
  structuredSummary: sanitizedString(5, 800),
});

export const createClaimSchema = z.object({
  foundItemId: sanitizedString(1, 128),
  lostItemId: optionalSanitizedString(128),
  matchId: optionalSanitizedString(128),
  privateVerificationDetails: sanitizedString(10, 2000),
  ownershipProofNotes: optionalSanitizedString(1000),
  contactMessage: optionalSanitizedString(500),
});

export const reviewClaimSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'recovered']),
  reviewNotes: sanitizedString(3, 1000),
});

export const matchingWeightsSchema = z
  .object({
    category: z.number().min(0).max(1).default(DEFAULT_MATCHING_WEIGHTS.category),
    descriptionSimilarity: z
      .number()
      .min(0)
      .max(1)
      .default(DEFAULT_MATCHING_WEIGHTS.descriptionSimilarity),
    imageCharacteristics: z
      .number()
      .min(0)
      .max(1)
      .default(DEFAULT_MATCHING_WEIGHTS.imageCharacteristics),
    color: z.number().min(0).max(1).default(DEFAULT_MATCHING_WEIGHTS.color),
    brand: z.number().min(0).max(1).default(DEFAULT_MATCHING_WEIGHTS.brand),
    locationProximity: z
      .number()
      .min(0)
      .max(1)
      .default(DEFAULT_MATCHING_WEIGHTS.locationProximity),
    timeDifference: z
      .number()
      .min(0)
      .max(1)
      .default(DEFAULT_MATCHING_WEIGHTS.timeDifference),
  })
  .refine(
    (w) =>
      w.category +
        w.descriptionSimilarity +
        w.imageCharacteristics +
        w.color +
        w.brand +
        w.locationProximity +
        w.timeDifference >
      0,
    { message: 'At least one matching weight must be greater than zero.' }
  );
