import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  retries: 0,
  use: {
    baseURL: 'http://localhost:5179',
    trace: 'on-first-retry',
  },
  webServer: [
    {
      command: 'npx tsx server/src/test/e2eServer.ts',
      port: 8091,
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: 'npx vite --port 5179',
      cwd: './client',
      port: 5179,
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        VITE_FIREBASE_API_KEY: 'AIzaSyE2ETestKeyForPlaywrightOnly',
        VITE_FIREBASE_AUTH_DOMAIN: 'demo-lost-found.firebaseapp.com',
        VITE_FIREBASE_PROJECT_ID: 'demo-lost-found',
        VITE_FIREBASE_STORAGE_BUCKET: 'demo-lost-found.firebasestorage.app',
        VITE_FIREBASE_MESSAGING_SENDER_ID: '1234567890',
        VITE_FIREBASE_APP_ID: '1:1234567890:web:e2etest',
        VITE_API_BASE_URL: 'http://localhost:8091',
      },
    },
  ],
});
