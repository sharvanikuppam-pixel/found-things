import { describe, expect, it } from 'vitest';
import {
  AI_VERIFICATION_DISCLAIMER,
  type ClaimRecord,
  type ItemReport,
} from '@lost-found/shared';
import { GeminiAiAnalyzer } from '../services/geminiService';
import { loadConfig } from '../config/env';
import {
  ImageValidationError,
  toPublicItem,
  toSanitizedClaim,
  validateUploadedImage,
} from './sanitizer';

describe('Security Sanitizer & AI Safeguards', () => {
  it('validates JPEG, PNG, and WebP magic bytes and rejects mismatched payloads', () => {
    const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(validateUploadedImage(validJpeg, 'image/jpeg').extension).toBe('jpg');

    const validWebp = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.from([0, 0, 0, 0]),
      Buffer.from('WEBP'),
    ]);
    expect(validateUploadedImage(validWebp, 'image/webp').extension).toBe('webp');

    const fakeJpeg = Buffer.from('MZ executable content disguised as jpeg');
    expect(() => validateUploadedImage(fakeJpeg, 'image/jpeg')).toThrow(
      ImageValidationError
    );

    expect(() => validateUploadedImage(validJpeg, 'image/png')).toThrow(
      ImageValidationError
    );
  });

  it('redacts sensitive exact location and finder traits from public view', () => {
    const foundItem: ItemReport = {
      id: 'f-1',
      type: 'found',
      reporterId: 'finder-1',
      reporterName: 'Casey',
      itemName: 'Gold Watch',
      category: 'Jewelry & Watches',
      description: 'Found a gold wristwatch near Fountain Plaza.',
      identifyingCharacteristics: 'Engraved initials R.M. on backplate.',
      eventDateTime: '2026-12-09T12:00:00.000Z',
      location: {
        areaLabel: 'Fountain Plaza',
        exactSpot: 'Locked inside Security Safe #3',
      },
      contactPreference: 'phone',
      contactValue: '+1-555-0199',
      isSensitiveOrValuable: true,
      aiAnalysisStatus: 'skipped',
      status: 'active',
      createdAt: '2026-12-09T12:05:00.000Z',
      updatedAt: '2026-12-09T12:05:00.000Z',
    };

    const publicView = toPublicItem(foundItem, { uid: 'stranger', role: 'user' });
    expect(publicView.location.locationRedacted).toBe(true);
    expect(publicView.location.exactSpot).toBeUndefined();
    expect(publicView.identifyingCharacteristics).toBeUndefined();
    expect((publicView as unknown as Record<string, unknown>).contactValue).toBeUndefined();

    const adminView = toPublicItem(foundItem, { uid: 'admin-1', role: 'admin' });
    expect(adminView.location.locationRedacted).toBe(false);
    expect(adminView.location.exactSpot).toBe('Locked inside Security Safe #3');
    expect(adminView.identifyingCharacteristics).toContain('R.M.');
  });

  it('strips private claim verification details from unauthorized viewers', () => {
    const claim: ClaimRecord = {
      id: 'c-1',
      foundItemId: 'f-1',
      claimantId: 'claimant-1',
      claimantName: 'Robin',
      claimantEmail: 'robin@example.com',
      foundReporterId: 'finder-1',
      privateVerificationDetails: 'Engraved R.M. 2018 inside clasp',
      ownershipProofNotes: 'Receipt PDF available',
      contactMessage: 'Call after 5pm',
      status: 'pending',
      createdAt: '2026-12-09T13:00:00.000Z',
      updatedAt: '2026-12-09T13:00:00.000Z',
    };

    const finderView = toSanitizedClaim(claim, { uid: 'finder-1', role: 'user' });
    expect(finderView.privateVerificationDetails).toBeUndefined();
    expect(finderView.claimantEmail).toBeUndefined();

    const claimantView = toSanitizedClaim(claim, { uid: 'claimant-1', role: 'user' });
    expect(claimantView.privateVerificationDetails).toBe('Engraved R.M. 2018 inside clasp');

    const adminView = toSanitizedClaim(claim, { uid: 'admin-1', role: 'admin' });
    expect(adminView.privateVerificationDetails).toBe('Engraved R.M. 2018 inside clasp');
    expect(adminView.claimantEmail).toBe('robin@example.com');
  });

  it('handles unconfigured Gemini API honestly without fabricating AI results', async () => {
    const config = { ...loadConfig(), geminiApiKey: '' };
    const analyzer = new GeminiAiAnalyzer(config);
    expect(analyzer.isConfigured()).toBe(false);

    const png = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489',
      'hex'
    );
    const result = await analyzer.analyzeImage({
      buffer: png,
      mimeType: 'image/png',
    });

    expect(result.status).toBe('unavailable');
    expect(result.analysis).toBeNull();
    expect(AI_VERIFICATION_DISCLAIMER).toContain('never serves as proof');
  });
});
