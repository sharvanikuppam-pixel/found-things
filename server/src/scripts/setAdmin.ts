/**
 * Secure server-side CLI script to grant admin privileges to an existing user.
 * Usage: npx tsx server/src/scripts/setAdmin.ts user@example.com
 */
import { loadConfig } from '../config/env';
import { initializeFirebase } from '../config/firebase';
import { FirestoreDataStore } from '../repositories/firestoreStore';

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) {
    console.error('Usage: npx tsx server/src/scripts/setAdmin.ts <email>');
    process.exit(1);
  }

  const config = loadConfig();
  const firebase = initializeFirebase(config);
  if (!firebase.initialized || !firebase.auth || !firebase.db) {
    console.error('Firebase Admin SDK is not configured. Check your environment variables.');
    process.exit(1);
  }

  const userRecord = await firebase.auth.getUserByEmail(email);
  await firebase.auth.setCustomUserClaims(userRecord.uid, { role: 'admin' });

  const store = new FirestoreDataStore(firebase.db);
  const existing = await store.getUser(userRecord.uid);
  const now = new Date().toISOString();

  await store.upsertUser({
    uid: userRecord.uid,
    email,
    displayName: existing?.displayName || userRecord.displayName || email.split('@')[0],
    role: 'admin',
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  });

  console.log(`Granted admin role to ${email} (uid: ${userRecord.uid}).`);
}

main().catch((err) => {
  console.error('Failed to set admin role:', err);
  process.exit(1);
});
