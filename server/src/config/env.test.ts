import { describe, expect, it } from 'vitest';
import { isPlaceholderEnv, loadConfig, validateConfiguration } from './env';
import { initializeFirebase } from './firebase';

describe('Environment & Firebase Configuration Validation', () => {
  it('identifies empty and template placeholder environment values', () => {
    expect(isPlaceholderEnv('')).toBe(true);
    expect(isPlaceholderEnv('your_gemini_api_key_here')).toBe(true);
    expect(isPlaceholderEnv('your-firebase-project-id')).toBe(true);
    expect(isPlaceholderEnv('lost-found-prod-123')).toBe(false);
  });

  it('detects frontend/backend Firebase project and bucket mismatches', () => {
    const base = loadConfig();
    const result = validateConfiguration({
      ...base,
      geminiApiKey: 'real-gemini-key-abc',
      firebaseProjectId: 'project-alpha',
      firebaseStorageBucket: 'project-alpha.firebasestorage.app',
      viteFirebaseApiKey: 'AIzaSyFakePublicWebKeyForTest123',
      viteFirebaseAuthDomain: 'project-alpha.firebaseapp.com',
      viteFirebaseProjectId: 'project-beta',
      viteFirebaseStorageBucket: 'project-beta.firebasestorage.app',
      viteFirebaseMessagingSenderId: '1234567890',
      viteFirebaseAppId: '1:1234567890:web:abcdef',
      firebaseServiceAccountJson: '',
    });

    expect(result.firebaseEnvConsistent).toBe(false);
    expect(result.geminiConfigured).toBe(true);
    expect(
      result.warnings.some((w) => w.includes('VITE_FIREBASE_PROJECT_ID does not match'))
    ).toBe(true);
    expect(
      result.warnings.some((w) =>
        w.includes('VITE_FIREBASE_STORAGE_BUCKET does not match')
      )
    ).toBe(true);
  });

  it('handles placeholder or malformed service account JSON safely without throwing', () => {
    const base = loadConfig();
    const uninit = initializeFirebase({
      ...base,
      firebaseProjectId: 'your-firebase-project-id',
      firebaseStorageBucket: 'your-firebase-project-id.firebasestorage.app',
      firebaseServiceAccountJson: '',
    });
    expect(uninit.initialized).toBe(false);

    const malformed = initializeFirebase({
      ...base,
      firebaseProjectId: 'real-project-123',
      firebaseStorageBucket: 'real-project-123.firebasestorage.app',
      firebaseServiceAccountJson: '{not-valid-json',
    });
    expect(malformed.initialized).toBe(false);
  });
});
