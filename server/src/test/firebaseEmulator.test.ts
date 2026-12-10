import { afterAll, describe, expect, it } from 'vitest';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { FirestoreDataStore } from '../repositories/firestoreStore';
import { FirebaseImageStorageService } from '../services/storageService';

const EMULATOR_PROJECT_ID = 'demo-lost-found';
const hasFirestoreEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const hasAuthEmulator = Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST);
const hasStorageEmulator = Boolean(process.env.FIREBASE_STORAGE_EMULATOR_HOST);

function getEmulatorAdmin() {
  const app =
    getApps().length > 0
      ? getApps()[0]
      : initializeApp({
          projectId: EMULATOR_PROJECT_ID,
          storageBucket: `${EMULATOR_PROJECT_ID}.appspot.com`,
        });
  return {
    app,
    db: getFirestore(app),
    auth: getAuth(app),
    storage: getStorage(app),
  };
}

const SAMPLE_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

describe.runIf(hasFirestoreEmulator)('Firebase Emulator Integration', () => {
  const createdItemIds: string[] = [];
  const createdUserUids: string[] = [];
  const createdClaimIds: string[] = [];

  afterAll(async () => {
    const { db, auth } = getEmulatorAdmin();
    for (const id of createdItemIds) {
      await db.collection('items').doc(id).delete().catch(() => undefined);
    }
    for (const id of createdClaimIds) {
      await db.collection('claims').doc(id).delete().catch(() => undefined);
    }
    for (const uid of createdUserUids) {
      await db.collection('users').doc(uid).delete().catch(() => undefined);
      if (hasAuthEmulator) {
        await auth.deleteUser(uid).catch(() => undefined);
      }
    }
  });

  it('writes lost/found items, queries with cursor pagination, creates claims, and deletes items', async () => {
    const { db } = getEmulatorAdmin();
    const store = new FirestoreDataStore(db);
    const now = new Date().toISOString();

    await store.createItem({
      id: 'emu-lost-1',
      type: 'lost',
      reporterId: 'emu-user-1',
      reporterName: 'Lost Reporter',
      itemName: 'Navy Laptop Backpack',
      category: 'Bags & Luggage',
      description: 'Lost navy laptop backpack in lecture hall.',
      identifyingCharacteristics: 'Silver zipper pull with scuff',
      eventDateTime: now,
      location: { areaLabel: 'North Lecture Hall' },
      contactPreference: 'in_app_only',
      isSensitiveOrValuable: false,
      aiAnalysisStatus: 'skipped',
      searchTokens: ['navy', 'laptop', 'backpack', 'north', 'lecture'],
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
    createdItemIds.push('emu-lost-1');

    await store.createItem({
      id: 'emu-found-1',
      type: 'found',
      reporterId: 'emu-finder-1',
      reporterName: 'Found Reporter',
      itemName: 'Emulator Keycard',
      category: 'Keys',
      description: 'Found white RFID keycard near Lobby.',
      identifyingCharacteristics: 'Serial 9912',
      eventDateTime: now,
      location: { areaLabel: 'Main Lobby' },
      contactPreference: 'in_app_only',
      isSensitiveOrValuable: true,
      aiAnalysisStatus: 'skipped',
      searchTokens: ['keycard', 'rfid', 'lobby'],
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
    createdItemIds.push('emu-found-1');

    const page = await store.listItemsPaginated({ limit: 10, type: 'found' });
    expect(page.items.some((i) => i.id === 'emu-found-1')).toBe(true);

    await store.createClaim({
      id: 'emu-claim-1',
      foundItemId: 'emu-found-1',
      lostItemId: 'emu-lost-1',
      claimantId: 'emu-user-1',
      claimantName: 'Lost Reporter',
      claimantEmail: 'lost@example.com',
      foundReporterId: 'emu-finder-1',
      privateVerificationDetails: 'Serial 9912 stamped on back corner',
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
    createdClaimIds.push('emu-claim-1');

    const claimSnap = await store.getClaim('emu-claim-1');
    expect(claimSnap?.status).toBe('pending');

    const analytics = await store.getAdminAnalyticsSummary();
    expect(analytics.totalReports).toBeGreaterThanOrEqual(2);
    expect(analytics.pendingClaims).toBeGreaterThanOrEqual(1);

    const deleted = await store.deleteItem('emu-found-1');
    expect(deleted).toBe(true);
  });

  it.runIf(hasAuthEmulator)(
    'registers Auth Emulator users and enforces Firestore security rules against escalation & private reads',
    async () => {
      const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST!;
      const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST!;
      const { db } = getEmulatorAdmin();

      // Register two emulator users via Auth Emulator Identity Toolkit REST API
      const registerUser = async (email: string) => {
        const res = await fetch(
          `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email,
              password: 'TestPassword!123',
              returnSecureToken: true,
            }),
          }
        );
        expect(res.ok).toBe(true);
        return (await res.json()) as { localId: string; idToken: string };
      };

      const owner = await registerUser(`owner-${Date.now()}@example.com`);
      const attacker = await registerUser(`attacker-${Date.now()}@example.com`);
      createdUserUids.push(owner.localId, attacker.localId);

      await db.collection('claims').doc('emu-private-claim').set({
        id: 'emu-private-claim',
        claimantId: owner.localId,
        privateVerificationDetails: 'Secret engraved PIN 4821',
        status: 'pending',
      });
      createdClaimIds.push('emu-private-claim');

      // Attacker cannot create user profile with escalated role='admin'
      const escalateRes = await fetch(
        `http://${firestoreHost}/v1/projects/${EMULATOR_PROJECT_ID}/databases/(default)/documents/users/${attacker.localId}`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${attacker.idToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            fields: {
              role: { stringValue: 'admin' },
            },
          }),
        }
      );
      expect(escalateRes.status).toBe(403);

      // Attacker cannot read owner's private claim
      const readClaimRes = await fetch(
        `http://${firestoreHost}/v1/projects/${EMULATOR_PROJECT_ID}/databases/(default)/documents/claims/emu-private-claim`,
        {
          headers: { Authorization: `Bearer ${attacker.idToken}` },
        }
      );
      expect(readClaimRes.status).toBe(403);
    }
  );

  it.runIf(hasStorageEmulator)(
    'uploads & deletes images via Storage Emulator and blocks unauthenticated client writes per storage.rules',
    async () => {
      const storageHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST!;
      const { storage } = getEmulatorAdmin();
      const storageService = new FirebaseImageStorageService(
        storage,
        `${EMULATOR_PROJECT_ID}.appspot.com`
      );

      const uploaded = await storageService.uploadItemImage('found', 'emu-img-1', {
        buffer: SAMPLE_PNG,
        mimeType: 'image/png',
        extension: 'png',
      });
      expect(uploaded).not.toBeNull();
      await storageService.deleteItemImage(uploaded!.storagePath);

      // Unauthenticated direct upload must be blocked by storage.rules
      const anonWrite = await fetch(
        `http://${storageHost}/v0/b/${EMULATOR_PROJECT_ID}.appspot.com/o?uploadType=media&name=items%2Ffound%2Fblocked.png`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'image/png' },
          body: SAMPLE_PNG,
        }
      );
      expect([401, 403]).toContain(anonWrite.status);
    }
  );
});
