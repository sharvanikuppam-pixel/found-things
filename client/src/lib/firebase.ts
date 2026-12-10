import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

function isValidWebValue(val?: string): boolean {
  if (!val) return false;
  const t = val.trim();
  return Boolean(t) && !t.startsWith('your_') && !t.includes('your-firebase-project-id');
}

export const isFirebaseWebConfigured = Boolean(
  isValidWebValue(firebaseConfig.apiKey) &&
    isValidWebValue(firebaseConfig.authDomain) &&
    isValidWebValue(firebaseConfig.projectId)
);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;

if (isFirebaseWebConfigured) {
  app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  auth = getAuth(app);
}

export { app, auth };
