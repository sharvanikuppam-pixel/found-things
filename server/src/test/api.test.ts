import request from 'supertest';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { AI_VERIFICATION_DISCLAIMER } from '@lost-found/shared';
import { createApp } from '../app';
import { loadConfig, type AppConfig } from '../config/env';
import type { DecodedTokenUser, TokenVerifier } from '../middleware/auth';
import type { AiAnalyzer } from '../services/geminiService';
import type { ImageStorageService } from '../services/storageService';
import { InMemoryDataStore } from './inMemoryStore';

// Minimal valid 1x1 PNG buffer (signature + IHDR + IDAT + IEND)
const VALID_PNG_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

const TEST_TOKENS: Record<string, DecodedTokenUser> = {
  'token-lost-user': {
    uid: 'uid-lost',
    email: 'lost@example.com',
    name: 'Sam Owner',
  },
  'token-found-user': {
    uid: 'uid-found',
    email: 'found@example.com',
    name: 'Jordan Finder',
  },
  'token-other-user': {
    uid: 'uid-other',
    email: 'other@example.com',
    name: 'Taylor Bystander',
  },
  'token-admin': {
    uid: 'uid-admin',
    email: 'admin@example.com',
    name: 'Platform Admin',
  },
};

class TestTokenVerifier implements TokenVerifier {
  isConfigured() {
    return true;
  }
  async verifyIdToken(token: string): Promise<DecodedTokenUser> {
    const user = TEST_TOKENS[token];
    if (!user) throw new Error('Invalid token');
    return user;
  }
}

class TestAiAnalyzer implements AiAnalyzer {
  isConfigured() {
    return true;
  }
  async analyzeImage() {
    return {
      status: 'completed' as const,
      analysis: {
        probableCategory: 'Wallet & Cards' as const,
        objectLabel: 'Black leather bifold wallet',
        colors: ['black'],
        shape: 'rectangular folded',
        brand: 'Fossil',
        distinctiveFeatures: ['pebbled leather texture', 'silver emblem'],
        condition: 'good',
        confidence: 'high' as const,
        uncertaintyNotes: 'Interior contents are not visible in the photo.',
        structuredSummary: 'Black Fossil pebbled leather bifold wallet.',
        analyzedAt: new Date().toISOString(),
        model: 'gemini-2.5-flash',
        disclaimer: AI_VERIFICATION_DISCLAIMER,
      },
    };
  }
}

class TestStorageService implements ImageStorageService {
  deletedPaths: string[] = [];
  isConfigured() {
    return true;
  }
  async uploadItemImage(itemType: 'lost' | 'found', itemId: string) {
    return {
      imageUrl: `https://firebasestorage.googleapis.com/v0/b/test/o/items%2F${itemType}%2F${itemId}.png?alt=media&token=test`,
      storagePath: `items/${itemType}/${itemId}/photo.png`,
    };
  }
  async deleteItemImage(storagePath: string) {
    this.deletedPaths.push(storagePath);
  }
}

function buildTestHarness() {
  const store = new InMemoryDataStore();
  const storage = new TestStorageService();
  const config: AppConfig = {
    nodeEnv: 'test',
    port: 8080,
    allowedOrigins: ['http://localhost:5173'],
    geminiApiKey: 'test-key',
    geminiModel: 'gemini-3.5-flash-lite',
    firebaseProjectId: 'test-project',
    firebaseStorageBucket: 'test-bucket',
    firebaseServiceAccountJson: '',
    viteFirebaseProjectId: 'test-project',
    viteFirebaseStorageBucket: 'test-bucket',
    adminEmails: new Set(['admin@example.com']),
    matchMinScore: 35,
  };

  const app = createApp({
    config,
    store,
    verifier: new TestTokenVerifier(),
    ai: new TestAiAnalyzer(),
    storage,
    disableRateLimit: true,
  });

  return { app, store, storage };
}

describe('Lost & Found Detective API', () => {
  let app: ReturnType<typeof createApp>;
  let store: InMemoryDataStore;
  let storage: TestStorageService;

  beforeEach(() => {
    const harness = buildTestHarness();
    app = harness.app;
    store = harness.store;
    storage = harness.storage;
  });

  it('exposes a healthy /health endpoint', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.integrations.firestore).toBe(true);
  });

  it('rejects unauthenticated requests to protected endpoints with 401', async () => {
    const res1 = await request(app).post('/api/items').send({});
    expect(res1.status).toBe(401);

    const res2 = await request(app).get('/api/matches');
    expect(res2.status).toBe(401);

    const res3 = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', 'Bearer invalid-token');
    expect(res3.status).toBe(401);
  });

  it('validates invalid item input and rejects spoofed image magic bytes', async () => {
    const badInput = await request(app)
      .post('/api/items')
      .set('Authorization', 'Bearer token-lost-user')
      .send({
        type: 'lost',
        itemName: 'A',
        category: 'InvalidCategory',
      });
    expect(badInput.status).toBe(400);
    expect(badInput.body.error.code).toBe('VALIDATION_ERROR');

    const spoofedFile = Buffer.from('<svg><script>alert(1)</script></svg>', 'utf8');
    const spoofedUpload = await request(app)
      .post('/api/items')
      .set('Authorization', 'Bearer token-lost-user')
      .field(
        'payload',
        JSON.stringify({
          type: 'lost',
          itemName: 'Black Fossil Wallet',
          category: 'Wallet & Cards',
          description: 'Lost my black Fossil leather wallet near Union Station.',
          identifyingCharacteristics: 'Contains blue metro card and initials S.O.',
          eventDateTime: '2026-12-09T09:00:00.000Z',
          location: { areaLabel: 'Union Station Concourse' },
          contactPreference: 'in_app_only',
        })
      )
      .attach('image', spoofedFile, {
        filename: 'evil.png',
        contentType: 'image/png',
      });

    expect(spoofedUpload.status).toBe(400);
    expect(spoofedUpload.body.error.code).toBe('INVALID_IMAGE');
  });

  it('reports lost & found items, protects private fields, generates matches, and notifies both users', async () => {
    // 1. Report Lost Item with valid PNG
    const lostRes = await request(app)
      .post('/api/items')
      .set('Authorization', 'Bearer token-lost-user')
      .field(
        'payload',
        JSON.stringify({
          type: 'lost',
          itemName: 'Black Fossil Leather Wallet',
          category: 'Wallet & Cards',
          description: 'Lost a black Fossil leather bifold wallet near Union Station.',
          identifyingCharacteristics: 'University ID card inside and small silver emblem.',
          eventDateTime: '2026-12-09T09:00:00.000Z',
          location: {
            areaLabel: 'Union Station West Hall',
            exactSpot: 'Bench near Gate 4',
            latitude: 34.0562,
            longitude: -118.2365,
          },
          contactPreference: 'email',
          contactValue: 'private-owner@example.com',
        })
      )
      .attach('image', VALID_PNG_BUFFER, {
        filename: 'wallet.png',
        contentType: 'image/png',
      });

    expect(lostRes.status).toBe(201);
    expect(lostRes.body.item.aiAnalysisStatus).toBe('completed');
    expect(lostRes.body.item.aiAnalysis.brand).toBe('Fossil');
    // Private contactValue must never be returned even on item payload
    expect(lostRes.body.item.contactValue).toBeUndefined();

    // 2. Report Found Item by different user
    const foundRes = await request(app)
      .post('/api/items')
      .set('Authorization', 'Bearer token-found-user')
      .field(
        'payload',
        JSON.stringify({
          type: 'found',
          itemName: 'Fossil Black Wallet',
          category: 'Wallet & Cards',
          description: 'Found a black leather Fossil bifold wallet on a bench at Union Station.',
          identifyingCharacteristics: 'Has a university student ID inside slot 2.',
          eventDateTime: '2026-12-09T11:30:00.000Z',
          location: {
            areaLabel: 'Union Station West Hall',
            exactSpot: 'Security Desk Locker B',
            latitude: 34.0563,
            longitude: -118.2364,
          },
          contactPreference: 'in_app_only',
        })
      )
      .attach('image', VALID_PNG_BUFFER, {
        filename: 'found-wallet.png',
        contentType: 'image/png',
      });

    expect(foundRes.status).toBe(201);
    expect(foundRes.body.matchesCreated.length).toBe(1);
    const matchView = foundRes.body.matchesCreated[0];
    expect(matchView.match.score).toBeGreaterThanOrEqual(75);
    expect(matchView.match.confidenceLevel).toBe('high');

    // 3. Public GET /api/items/:id must redact exactSpot and finder identifyingCharacteristics
    const publicFoundRes = await request(app)
      .get(`/api/items/${foundRes.body.item.id}`)
      .set('Authorization', 'Bearer token-other-user');

    expect(publicFoundRes.status).toBe(200);
    expect(publicFoundRes.body.item.location.locationRedacted).toBe(true);
    expect(publicFoundRes.body.item.location.exactSpot).toBeUndefined();
    expect(publicFoundRes.body.item.identifyingCharacteristics).toBeUndefined();
    expect(publicFoundRes.body.item.contactValue).toBeUndefined();

    // 4. Lost user sees the match in GET /api/matches and received a notification
    const matchesRes = await request(app)
      .get('/api/matches')
      .set('Authorization', 'Bearer token-lost-user');
    expect(matchesRes.status).toBe(200);
    expect(matchesRes.body.matches).toHaveLength(1);

    const notifRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', 'Bearer token-lost-user');
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.unreadCount).toBe(1);
    expect(notifRes.body.notifications[0].type).toBe('match_found');
  });

  it('enforces ownership claim permissions and admin-only review & recovery workflow', async () => {
    // Seed admin user in store so admin notifications fire
    await store.upsertUser({
      uid: 'uid-admin',
      email: 'admin@example.com',
      displayName: 'Platform Admin',
      role: 'admin',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const lostRes = await request(app)
      .post('/api/items')
      .set('Authorization', 'Bearer token-lost-user')
      .send({
        type: 'lost',
        itemName: 'Silver MacBook Air',
        category: 'Electronics',
        description: 'Lost silver MacBook Air 13 inch in lecture hall.',
        identifyingCharacteristics: 'Sticker of a blue mountain on bottom case.',
        eventDateTime: '2026-12-09T12:00:00.000Z',
        location: { areaLabel: 'Engineering Building' },
        contactPreference: 'in_app_only',
      });

    const foundRes = await request(app)
      .post('/api/items')
      .set('Authorization', 'Bearer token-found-user')
      .send({
        type: 'found',
        itemName: 'MacBook Air Silver',
        category: 'Electronics',
        description: 'Found silver MacBook Air laptop in Engineering Building room 204.',
        identifyingCharacteristics: 'Blue mountain sticker underneath.',
        eventDateTime: '2026-12-09T14:00:00.000Z',
        location: { areaLabel: 'Engineering Building' },
        contactPreference: 'in_app_only',
      });

    const foundItemId = foundRes.body.item.id;
    const lostItemId = lostRes.body.item.id;
    const matchId = foundRes.body.matchesCreated[0]?.match.id;

    // Finder cannot claim own found item
    const selfClaim = await request(app)
      .post('/api/claims')
      .set('Authorization', 'Bearer token-found-user')
      .send({
        foundItemId,
        privateVerificationDetails: 'I found it so I know what it looks like.',
      });
    expect(selfClaim.status).toBe(400);

    // Owner submits valid ownership claim
    const claimRes = await request(app)
      .post('/api/claims')
      .set('Authorization', 'Bearer token-lost-user')
      .send({
        foundItemId,
        lostItemId,
        matchId,
        privateVerificationDetails:
          'Serial ends in 9K2Q, lock screen has photo of golden retriever, blue mountain sticker on base.',
        ownershipProofNotes: 'Have AppleCare receipt.',
      });

    expect(claimRes.status).toBe(201);
    const claimId = claimRes.body.claim.id;
    expect(claimRes.body.claim.privateVerificationDetails).toContain('9K2Q');

    // Duplicate claim blocked
    const dupRes = await request(app)
      .post('/api/claims')
      .set('Authorization', 'Bearer token-lost-user')
      .send({
        foundItemId,
        privateVerificationDetails: 'Trying duplicate submission with details.',
      });
    expect(dupRes.status).toBe(409);

    // Unrelated user AND even the finder cannot read private claim endpoint directly
    const bystanderGet = await request(app)
      .get(`/api/claims/${claimId}`)
      .set('Authorization', 'Bearer token-other-user');
    expect(bystanderGet.status).toBe(403);

    const finderGet = await request(app)
      .get(`/api/claims/${claimId}`)
      .set('Authorization', 'Bearer token-found-user');
    expect(finderGet.status).toBe(403);

    // Non-admin cannot access admin routes
    const nonAdminAnalytics = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', 'Bearer token-lost-user');
    expect(nonAdminAnalytics.status).toBe(403);

    const nonAdminReview = await request(app)
      .patch(`/api/admin/claims/${claimId}/review`)
      .set('Authorization', 'Bearer token-lost-user')
      .send({ decision: 'approved', reviewNotes: 'Self-approving attempt' });
    expect(nonAdminReview.status).toBe(403);

    // Admin inspects claims (sees private verification details) and approves
    const adminClaims = await request(app)
      .get('/api/admin/claims?status=pending')
      .set('Authorization', 'Bearer token-admin');
    expect(adminClaims.status).toBe(200);
    expect(adminClaims.body.claims).toHaveLength(1);
    expect(adminClaims.body.claims[0].claim.privateVerificationDetails).toContain('9K2Q');

    const approveRes = await request(app)
      .patch(`/api/admin/claims/${claimId}/review`)
      .set('Authorization', 'Bearer token-admin')
      .send({
        decision: 'approved',
        reviewNotes: 'Serial suffix and sticker confirmed against finder report.',
      });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.claim.status).toBe('approved');

    // Admin marks item recovered
    const recoverRes = await request(app)
      .patch(`/api/admin/claims/${claimId}/review`)
      .set('Authorization', 'Bearer token-admin')
      .send({
        decision: 'recovered',
        reviewNotes: 'Owner collected MacBook at campus security desk.',
      });
    expect(recoverRes.status).toBe(200);
    expect(recoverRes.body.claim.status).toBe('recovered');

    // Analytics and audit logs reflect recovery
    const analyticsRes = await request(app)
      .get('/api/admin/analytics')
      .set('Authorization', 'Bearer token-admin');
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.analytics.recoveredItems).toBe(2);

    const auditRes = await request(app)
      .get('/api/admin/audit-logs')
      .set('Authorization', 'Bearer token-admin');
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.logs.some((l: { action: string }) => l.action === 'claim_recovered')).toBe(
      true
    );
  });

  it('prevents privilege escalation, cross-user modification, invalid IDs, and supports pagination + AI analysis endpoint', async () => {
    // 1. Privilege escalation attempt on /api/auth/me rejected by strict schema
    const escalateRes = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', 'Bearer token-lost-user')
      .send({ displayName: 'Attacker', role: 'admin' });
    expect(escalateRes.status).toBe(400);

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer token-lost-user');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.role).toBe('user');

    // 2. Malformed path parameter rejected
    const badIdRes = await request(app).get('/api/items/bad$id!value');
    expect(badIdRes.status).toBe(400);
    expect(badIdRes.body.error.code).toBe('VALIDATION_ERROR');

    // 3. AI analyze-image endpoint auth & success
    const unauthAi = await request(app).post('/api/ai/analyze-image');
    expect(unauthAi.status).toBe(401);

    const validAi = await request(app)
      .post('/api/ai/analyze-image')
      .set('Authorization', 'Bearer token-lost-user')
      .attach('image', VALID_PNG_BUFFER, {
        filename: 'wallet.png',
        contentType: 'image/png',
      });
    expect(validAi.status).toBe(200);
    expect(validAi.body.status).toBe('completed');
    expect(validAi.body.analysis.brand).toBe('Fossil');

    // 4. Create 3 items and verify pagination + cross-user PATCH forbidden
    const createdIds: string[] = [];
    for (let idx = 1; idx <= 3; idx++) {
      const r = await request(app)
        .post('/api/items')
        .set('Authorization', 'Bearer token-lost-user')
        .send({
          type: 'lost',
          itemName: `Umbrella ${idx}`,
          category: 'Other',
          description: `Black compact umbrella number ${idx} lost near Metro.`,
          identifyingCharacteristics: `Tag #${idx}`,
          eventDateTime: '2026-12-09T09:00:00.000Z',
          location: { areaLabel: 'Metro Plaza' },
          contactPreference: 'in_app_only',
        });
      expect(r.status).toBe(201);
      expect(Array.isArray(r.body.workflowTrace)).toBe(true);
      createdIds.push(r.body.item.id);
    }

    const crossUserPatch = await request(app)
      .patch(`/api/items/${createdIds[0]}`)
      .set('Authorization', 'Bearer token-other-user')
      .send({ status: 'archived' });
    expect(crossUserPatch.status).toBe(403);

    // Owner cannot self-set verification/recovery statuses directly
    const forgedRecovery = await request(app)
      .patch(`/api/items/${createdIds[0]}`)
      .set('Authorization', 'Bearer token-lost-user')
      .send({ status: 'recovered' });
    expect(forgedRecovery.status).toBe(403);

    // Owner CAN archive their own report
    const ownArchive = await request(app)
      .patch(`/api/items/${createdIds[1]}`)
      .set('Authorization', 'Bearer token-lost-user')
      .send({ status: 'archived' });
    expect(ownArchive.status).toBe(200);
    expect(ownArchive.body.item.status).toBe('archived');

    const page1 = await request(app).get('/api/items?page=1&limit=2');
    expect(page1.status).toBe(200);
    expect(page1.body.items).toHaveLength(2);
    expect(page1.body.pagination).toMatchObject({
      page: 1,
      limit: 2,
      total: 2,
      totalPages: 1,
      hasMore: false,
    });

    // 5. Admin rejection & deletion cleanup workflow (Storage + dangling matches)
    const lostWithPhoto = await request(app)
      .post('/api/items')
      .set('Authorization', 'Bearer token-lost-user')
      .field(
        'payload',
        JSON.stringify({
          type: 'lost',
          itemName: 'Blue Canvas Backpack',
          category: 'Bags & Luggage',
          description: 'Lost a blue canvas backpack in Student Center.',
          identifyingCharacteristics: 'Keychain with star attached.',
          eventDateTime: '2026-12-09T10:00:00.000Z',
          location: { areaLabel: 'Student Center' },
          contactPreference: 'in_app_only',
        })
      )
      .attach('image', VALID_PNG_BUFFER, {
        filename: 'backpack.png',
        contentType: 'image/png',
      });
    expect(lostWithPhoto.status).toBe(201);

    const foundRes = await request(app)
      .post('/api/items')
      .set('Authorization', 'Bearer token-found-user')
      .send({
        type: 'found',
        itemName: 'Blue Backpack',
        category: 'Bags & Luggage',
        description: 'Found a blue canvas backpack in Student Center.',
        identifyingCharacteristics: 'Keychain with star attached.',
        eventDateTime: '2026-12-09T12:00:00.000Z',
        location: { areaLabel: 'Student Center' },
        contactPreference: 'in_app_only',
      });
    expect(foundRes.body.matchesCreated.length).toBeGreaterThanOrEqual(1);

    const reEvaluate = await request(app)
      .post('/api/matches/evaluate')
      .set('Authorization', 'Bearer token-lost-user')
      .send({
        itemId: lostWithPhoto.body.item.id,
        weights: {
          category: 1,
          descriptionSimilarity: 0,
          imageCharacteristics: 0,
          color: 0,
          brand: 0,
          locationProximity: 0,
          timeDifference: 0,
        },
      });
    expect(reEvaluate.status).toBe(200);
    expect(reEvaluate.body.matches[0].match.score).toBe(100);

    const claimRes = await request(app)
      .post('/api/claims')
      .set('Authorization', 'Bearer token-other-user')
      .send({
        foundItemId: foundRes.body.item.id,
        privateVerificationDetails: 'Contains red notebook and calculator.',
      });
    expect(claimRes.status).toBe(201);

    const myClaimsRes = await request(app)
      .get('/api/claims/mine')
      .set('Authorization', 'Bearer token-other-user');
    expect(myClaimsRes.status).toBe(200);
    expect(myClaimsRes.body.claims[0].foundItemSummary.itemName).toBe('Blue Backpack');

    const rejectRes = await request(app)
      .patch(`/api/admin/claims/${claimRes.body.claim.id}/review`)
      .set('Authorization', 'Bearer token-admin')
      .send({
        decision: 'rejected',
        reviewNotes: 'Did not mention the star keychain or actual contents.',
      });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.claim.status).toBe('rejected');

    const revertedFound = await request(app).get(`/api/items/${foundRes.body.item.id}`);
    expect(revertedFound.body.item.status).toBe('active');

    const adminDeleteRes = await request(app)
      .delete(`/api/admin/items/${lostWithPhoto.body.item.id}`)
      .set('Authorization', 'Bearer token-admin');
    expect(adminDeleteRes.status).toBe(200);
    expect(adminDeleteRes.body.deletedMatches).toBeGreaterThanOrEqual(1);
    expect(storage.deletedPaths).toHaveLength(1);
  });

  it('enforces state-machine transitions, malformed JSON rejection, archived item hiding, and cross-user notification isolation', async () => {
    // 1. Malformed JSON in multipart payload rejected cleanly
    const malformedRes = await request(app)
      .post('/api/items')
      .set('Authorization', 'Bearer token-lost-user')
      .field('payload', '{not-valid-json');
    expect(malformedRes.status).toBe(400);
    expect(malformedRes.body.error.code).toBe('INVALID_PAYLOAD');

    // 2. Archived item hidden from public/strangers (404), visible to owner & admin (200)
    const lost = await request(app)
      .post('/api/items')
      .set('Authorization', 'Bearer token-lost-user')
      .send({
        type: 'lost',
        itemName: 'Archived Umbrella',
        category: 'Other',
        description: 'Lost navy compact umbrella near East Gate.',
        identifyingCharacteristics: 'White handle',
        eventDateTime: '2026-12-09T08:00:00.000Z',
        location: { areaLabel: 'East Gate' },
        contactPreference: 'in_app_only',
      });
    const lostId = lost.body.item.id;

    await request(app)
      .patch(`/api/items/${lostId}`)
      .set('Authorization', 'Bearer token-lost-user')
      .send({ status: 'archived' });

    const strangerArchived = await request(app)
      .get(`/api/items/${lostId}`)
      .set('Authorization', 'Bearer token-other-user');
    expect(strangerArchived.status).toBe(404);

    const ownerArchived = await request(app)
      .get(`/api/items/${lostId}`)
      .set('Authorization', 'Bearer token-lost-user');
    expect(ownerArchived.status).toBe(200);

    // 3. Evaluate matches rejects non-owner (403) and missing item (404)
    const nonOwnerEval = await request(app)
      .post('/api/matches/evaluate')
      .set('Authorization', 'Bearer token-other-user')
      .send({ itemId: lostId });
    expect(nonOwnerEval.status).toBe(403);

    const missingEval = await request(app)
      .post('/api/matches/evaluate')
      .set('Authorization', 'Bearer token-lost-user')
      .send({ itemId: 'nonexistent-item-123' });
    expect(missingEval.status).toBe(404);

    // 4. Claim state-machine transition guards & notification cross-user isolation
    const found = await request(app)
      .post('/api/items')
      .set('Authorization', 'Bearer token-found-user')
      .send({
        type: 'found',
        itemName: 'Leather Cardholder',
        category: 'Wallet & Cards',
        description: 'Found brown leather cardholder near North Exit.',
        identifyingCharacteristics: 'Contains transit card',
        eventDateTime: '2026-12-09T10:00:00.000Z',
        location: { areaLabel: 'North Exit' },
        contactPreference: 'in_app_only',
      });

    const claim = await request(app)
      .post('/api/claims')
      .set('Authorization', 'Bearer token-other-user')
      .send({
        foundItemId: found.body.item.id,
        privateVerificationDetails: 'Has blue metro card ending in 4410.',
      });
    const claimId = claim.body.claim.id;

    // Cross-user notification isolation check
    const claimantNotifs = await request(app)
      .get('/api/notifications')
      .set('Authorization', 'Bearer token-other-user');
    const notifId = claimantNotifs.body.notifications[0].id;

    const hijackRead = await request(app)
      .patch(`/api/notifications/${notifId}/read`)
      .set('Authorization', 'Bearer token-lost-user');
    expect(hijackRead.status).toBe(404);

    // Rejected claim cannot jump straight to recovered
    await request(app)
      .patch(`/api/admin/claims/${claimId}/review`)
      .set('Authorization', 'Bearer token-admin')
      .send({ decision: 'rejected', reviewNotes: 'Mismatch' });

    const invalidRecover = await request(app)
      .patch(`/api/admin/claims/${claimId}/review`)
      .set('Authorization', 'Bearer token-admin')
      .send({ decision: 'recovered', reviewNotes: 'Skipping approval' });
    expect(invalidRecover.status).toBe(409);
    expect(invalidRecover.body.error.code).toBe('INVALID_CLAIM_TRANSITION');

    // Approve then recover, then verify closed case cannot be modified
    await request(app)
      .patch(`/api/admin/claims/${claimId}/review`)
      .set('Authorization', 'Bearer token-admin')
      .send({ decision: 'approved', reviewNotes: 'Confirmed on second check' });
    await request(app)
      .patch(`/api/admin/claims/${claimId}/review`)
      .set('Authorization', 'Bearer token-admin')
      .send({ decision: 'recovered', reviewNotes: 'Handed over' });

    const reopenAttempt = await request(app)
      .patch(`/api/admin/claims/${claimId}/review`)
      .set('Authorization', 'Bearer token-admin')
      .send({ decision: 'rejected', reviewNotes: 'Trying to reopen closed case' });
    expect(reopenAttempt.status).toBe(409);
    expect(reopenAttempt.body.error.code).toBe('CLAIM_ALREADY_CLOSED');

    // Public stats accurately reflect aggregated counts and cache invalidation
    const statsRes = await request(app).get('/api/stats/public');
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.stats.totalReports).toBe(2);
    expect(statsRes.body.stats.recoveredItems).toBe(1);

    // Admin diagnostics endpoint requires admin role and reports safe cache/integration telemetry
    const userDiag = await request(app)
      .get('/api/admin/diagnostics')
      .set('Authorization', 'Bearer token-lost-user');
    expect(userDiag.status).toBe(403);

    const adminDiag = await request(app)
      .get('/api/admin/diagnostics')
      .set('Authorization', 'Bearer token-admin');
    expect(adminDiag.status).toBe(200);
    expect(adminDiag.body.integrations.firestore).toBe(true);
    expect(adminDiag.body.integrations.geminiAi).toBe(true);

    // Create one more active item so cursor pagination spans 2 visible non-archived items
    const extraLost = await request(app)
      .post('/api/items')
      .set('Authorization', 'Bearer token-lost-user')
      .send({
        type: 'lost',
        itemName: 'Silver Pen',
        category: 'Other',
        description: 'Lost silver fountain pen near Central Plaza.',
        identifyingCharacteristics: 'Blue ink cartridge',
        eventDateTime: '2026-12-09T11:00:00.000Z',
        location: { areaLabel: 'Central Plaza' },
        contactPreference: 'in_app_only',
      });
    expect(extraLost.status).toBe(201);

    // Cursor pagination returns remaining page accurately
    const cursorPage1 = await request(app).get('/api/items?limit=1');
    expect(cursorPage1.status).toBe(200);
    expect(cursorPage1.body.items).toHaveLength(1);
    expect(cursorPage1.body.pagination.hasMore).toBe(true);
    expect(cursorPage1.body.pagination.nextCursor).toBeTruthy();

    const cursorPage2 = await request(app).get(
      `/api/items?limit=1&cursor=${cursorPage1.body.pagination.nextCursor}`
    );
    expect(cursorPage2.status).toBe(200);
    expect(cursorPage2.body.items).toHaveLength(1);
    expect(cursorPage2.body.items[0].id).not.toBe(cursorPage1.body.items[0].id);

    // Malformed cursor parameter rejected cleanly by idParamSchema
    const badCursor = await request(app).get('/api/items?cursor=bad/../../path');
    expect(badCursor.status).toBe(400);

    // Admin item update, admin matches listing, and admin item delete audit trail
    const adminMatches = await request(app)
      .get('/api/admin/matches')
      .set('Authorization', 'Bearer token-admin');
    expect(adminMatches.status).toBe(200);

    const adminPatch = await request(app)
      .patch(`/api/admin/items/${extraLost.body.item.id}`)
      .set('Authorization', 'Bearer token-admin')
      .send({ status: 'archived' });
    expect(adminPatch.status).toBe(200);
    expect(adminPatch.body.item.status).toBe('archived');

    const adminDel = await request(app)
      .delete(`/api/admin/items/${extraLost.body.item.id}`)
      .set('Authorization', 'Bearer token-admin');
    expect(adminDel.status).toBe(200);
    expect(adminDel.body.success).toBe(true);
  });

  it('cleans up uploaded storage image if Firestore item persistence fails and exposes strict /health/ready', async () => {
    const deleteSpy = vi.fn().mockResolvedValue(undefined);
    const spyStorage = {
      isConfigured: () => true,
      uploadItemImage: vi.fn().mockResolvedValue({
        imageUrl: 'https://firebasestorage.googleapis.com/v0/b/test/o/orphan.png',
        storagePath: 'items/lost/orphan/test.png',
      }),
      deleteItemImage: deleteSpy,
    };

    const failingStore = new InMemoryDataStore();
    failingStore.createItem = vi
      .fn()
      .mockRejectedValue(new Error('Simulated Firestore write outage'));

    const isolatedApp = createApp({
      config: {
        ...loadConfig(),
        geminiApiKey: 'mock-test-key',
        firebaseProjectId: 'demo-lost-found',
        firebaseStorageBucket: 'demo-lost-found.firebasestorage.app',
        viteFirebaseProjectId: 'demo-lost-found',
        viteFirebaseStorageBucket: 'demo-lost-found.firebasestorage.app',
        adminEmails: new Set(['admin@example.com']),
      },
      store: failingStore,
      verifier: new TestTokenVerifier(),
      ai: new TestAiAnalyzer(),
      storage: spyStorage,
      disableRateLimit: true,
    });

    // /health/ready returns 200 when injected dependencies & project/bucket parity pass
    const readyRes = await request(isolatedApp).get('/health/ready');
    expect(readyRes.status).toBe(200);
    expect(readyRes.body.diagnostics.overallReady).toBe(true);

    // /health/ready returns 503 when Firebase integrations are unconfigured
    const unreadyApp = createApp({
      config: {
        ...loadConfig(),
        firebaseProjectId: 'your-firebase-project-id',
        firebaseStorageBucket: 'your-firebase-project-id.firebasestorage.app',
        firebaseServiceAccountJson: '',
      },
      disableRateLimit: true,
    });
    const unreadyRes = await request(unreadyApp).get('/health/ready');
    expect(unreadyRes.status).toBe(503);
    expect(unreadyRes.body.diagnostics.overallReady).toBe(false);

    const res = await request(isolatedApp)
      .post('/api/items')
      .set('Authorization', 'Bearer token-lost-user')
      .field(
        'payload',
        JSON.stringify({
          type: 'lost',
          itemName: 'Orphan Prevention Check',
          category: 'Keys',
          description: 'Testing rollback cleanup when database write fails.',
          identifyingCharacteristics: 'Silver keychain',
          eventDateTime: '2026-12-09T11:00:00.000Z',
          location: { areaLabel: 'North Gate' },
          contactPreference: 'in_app_only',
        })
      )
      .attach('image', VALID_PNG_BUFFER, {
        filename: 'keys.png',
        contentType: 'image/png',
      });

    expect(res.status).toBe(500);
    expect(deleteSpy).toHaveBeenCalledWith('items/lost/orphan/test.png');
  });
});
