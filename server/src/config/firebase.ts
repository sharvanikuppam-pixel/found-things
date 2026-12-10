import fs from 'node:fs';
import path from 'node:path';
import {
  applicationDefault,
  cert,
  getApp,
  getApps,
  initializeApp,
  type App,
  type Credential,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getStorage, type Storage } from 'firebase-admin/storage';
import type { AppConfig } from './env';
import { logger } from '../utils/logger';

export interface FirebaseClients {
  initialized: boolean;
  app: App | null;
  db: Firestore | null;
  auth: Auth | null;
  storage: Storage | null;
  bucketName: string;
}

function isPlaceholder(value: string): boolean {
  const trimmed = value.trim();
  return (
    !trimmed ||
    trimmed.startsWith('your_') ||
    trimmed.includes('your-firebase-project-id')
  );
}

export function initializeFirebase(config: AppConfig): FirebaseClients {
  if (getApps().length > 0) {
    const app = getApp();
    return {
      initialized: true,
      app,
      db: getFirestore(app),
      auth: getAuth(app),
      storage: getStorage(app),
      bucketName: config.firebaseStorageBucket,
    };
  }

  const projectIdValid = !isPlaceholder(config.firebaseProjectId);
  const bucketName = isPlaceholder(config.firebaseStorageBucket)
    ? ''
    : config.firebaseStorageBucket.trim();

  const hasExplicitJson = Boolean(
    config.firebaseServiceAccountJson &&
      !isPlaceholder(config.firebaseServiceAccountJson)
  );

  const gacPath = (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();
  const hasGacFile = Boolean(gacPath && fs.existsSync(path.resolve(gacPath)));
  const isCloudRun = Boolean(process.env.K_SERVICE);

  if (!projectIdValid || (!hasExplicitJson && !hasGacFile && !isCloudRun)) {
    return {
      initialized: false,
      app: null,
      db: null,
      auth: null,
      storage: null,
      bucketName,
    };
  }

  try {
    let credential: Credential;
    if (hasExplicitJson) {
      const parsed = JSON.parse(config.firebaseServiceAccountJson) as ServiceAccount;
      credential = cert(parsed);
    } else {
      credential = applicationDefault();
    }

    const app = initializeApp({
      credential,
      projectId: config.firebaseProjectId,
      storageBucket: bucketName || undefined,
    });

    const db = getFirestore(app);
    db.settings({ ignoreUndefinedProperties: true });

    return {
      initialized: true,
      app,
      db,
      auth: getAuth(app),
      storage: getStorage(app),
      bucketName,
    };
  } catch (err) {
    logger.error('Firebase initialization failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return {
      initialized: false,
      app: null,
      db: null,
      auth: null,
      storage: null,
      bucketName,
    };
  }
}
