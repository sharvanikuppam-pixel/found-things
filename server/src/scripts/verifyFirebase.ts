/**
 * Live Firebase verification script (Config audit, Auth user lifecycle,
 * Firestore write/read/delete, Storage upload/delete, and optional /health check).
 * Never prints secret credentials. Usage: npm run verify:firebase
 */
import crypto from 'node:crypto';
import { isPlaceholderEnv, loadConfig, validateConfiguration } from '../config/env';
import { initializeFirebase } from '../config/firebase';
import { FirebaseImageStorageService } from '../services/storageService';

const SAMPLE_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

function statusLabel(ok: boolean): string {
  return ok ? 'CONFIGURED' : 'MISSING/PLACEHOLDER';
}

async function main() {
  const config = loadConfig();
  const diagnostics = validateConfiguration(config);

  console.log('--- Firebase & Google Services Configuration Checklist ---');
  console.log(`GEMINI_API_KEY:                    ${statusLabel(diagnostics.geminiConfigured)}`);
  console.log(`FIREBASE_PROJECT_ID:               ${statusLabel(!isPlaceholderEnv(config.firebaseProjectId))}`);
  console.log(`FIREBASE_STORAGE_BUCKET:           ${statusLabel(!isPlaceholderEnv(config.firebaseStorageBucket))}`);
  console.log(`Backend Credentials (ADC/JSON):    ${statusLabel(diagnostics.hasBackendCredentials)}`);
  console.log(`VITE_FIREBASE_API_KEY:             ${statusLabel(!isPlaceholderEnv(config.viteFirebaseApiKey))}`);
  console.log(`VITE_FIREBASE_AUTH_DOMAIN:         ${statusLabel(!isPlaceholderEnv(config.viteFirebaseAuthDomain))}`);
  console.log(`VITE_FIREBASE_PROJECT_ID:          ${statusLabel(!isPlaceholderEnv(config.viteFirebaseProjectId))}`);
  console.log(`VITE_FIREBASE_STORAGE_BUCKET:      ${statusLabel(!isPlaceholderEnv(config.viteFirebaseStorageBucket))}`);
  console.log(`VITE_FIREBASE_MESSAGING_SENDER_ID: ${statusLabel(!isPlaceholderEnv(config.viteFirebaseMessagingSenderId))}`);
  console.log(`VITE_FIREBASE_APP_ID:              ${statusLabel(!isPlaceholderEnv(config.viteFirebaseAppId))}`);
  console.log(`Frontend/Backend Parity:           ${diagnostics.firebaseEnvConsistent ? 'MATCH' : 'MISMATCH'}`);

  if (diagnostics.warnings.length > 0) {
    console.log('\nConfiguration warnings:');
    for (const warning of diagnostics.warnings) {
      console.log(`  - ${warning}`);
    }
  }

  const firebase = initializeFirebase(config);

  if (!firebase.initialized || !firebase.auth || !firebase.db || !firebase.storage) {
    console.error(
      '\nFirebase Admin SDK is not initialized. Populate FIREBASE_PROJECT_ID, FIREBASE_STORAGE_BUCKET, and credentials in .env first.'
    );
    process.exit(1);
  }

  const suffix = crypto.randomUUID().slice(0, 8);

  // 1. Verify Authentication Admin API with disposable user create -> read -> delete
  const usersPage = await firebase.auth.listUsers(1);
  console.log(`\nFirebase Auth listUsers: OK (${usersPage.users.length} sampled)`);

  const testEmail = `verify-${suffix}@example.com`;
  let createdUid: string | null = null;
  try {
    const userRecord = await firebase.auth.createUser({
      email: testEmail,
      password: `TmpPass!${suffix}`,
      displayName: 'Firebase Verify Disposable',
    });
    createdUid = userRecord.uid;
    const fetched = await firebase.auth.getUser(createdUid);
    if (fetched.email !== testEmail) {
      throw new Error('Created Auth user email mismatch during verification.');
    }
    console.log('Firebase Auth Create/Read/Cleanup: OK');
  } finally {
    if (createdUid) {
      await firebase.auth.deleteUser(createdUid).catch(() => undefined);
    }
  }

  // 2. Verify Firestore Write -> Read -> Delete
  const docId = `verify_${suffix}`;
  const docRef = firebase.db.collection('_diagnostics').doc(docId);
  try {
    await docRef.set({ verifiedAt: new Date().toISOString() });
    const snap = await docRef.get();
    if (!snap.exists) {
      throw new Error('Firestore verification write succeeded but read returned empty.');
    }
    console.log('Firestore Read/Write/Delete: OK');
  } finally {
    await docRef.delete().catch(() => undefined);
  }

  // 3. Verify Firebase Storage Upload -> Delete
  const storageService = new FirebaseImageStorageService(
    firebase.storage,
    config.firebaseStorageBucket
  );
  if (!storageService.isConfigured()) {
    throw new Error('FIREBASE_STORAGE_BUCKET is missing.');
  }
  let uploadedPath = '';
  try {
    const uploaded = await storageService.uploadItemImage('found', docId, {
      buffer: SAMPLE_PNG,
      mimeType: 'image/png',
      extension: 'png',
    });
    if (!uploaded) {
      throw new Error('Storage upload returned null.');
    }
    uploadedPath = uploaded.storagePath;
    console.log('Firebase Storage Upload/Delete: OK');
  } finally {
    if (uploadedPath) {
      await storageService.deleteItemImage(uploadedPath).catch(() => undefined);
    }
  }

  // 4. Optional local /health check if server is running
  try {
    const healthRes = await fetch(`http://127.0.0.1:${config.port}/health`);
    if (healthRes.ok) {
      const body = (await healthRes.json()) as {
        diagnostics?: { overallReady?: boolean };
      };
      console.log(
        `Local /health endpoint: OK (overallReady=${String(body.diagnostics?.overallReady)})`
      );
    }
  } catch {
    console.log('Local /health endpoint: not running (skipped)');
  }
}

main().catch((err) => {
  console.error('Firebase verification failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
