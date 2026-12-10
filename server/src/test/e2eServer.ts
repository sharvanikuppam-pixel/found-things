import { AI_VERIFICATION_DISCLAIMER } from '@lost-found/shared';
import { createApp } from '../app';
import type { AppConfig } from '../config/env';
import type { DecodedTokenUser, TokenVerifier } from '../middleware/auth';
import type { AiAnalyzer } from '../services/geminiService';
import type { ImageStorageService } from '../services/storageService';
import { InMemoryDataStore } from './inMemoryStore';

class E2ETokenVerifier implements TokenVerifier {
  isConfigured() {
    return true;
  }

  async verifyIdToken(token: string): Promise<DecodedTokenUser> {
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new Error('Malformed E2E JWT');
    }
    const payload = JSON.parse(
      Buffer.from(parts[1], 'base64url').toString('utf8')
    ) as { sub?: string; user_id?: string; email?: string; name?: string };
    const uid = payload.user_id || payload.sub;
    if (!uid || !payload.email) {
      throw new Error('Invalid E2E JWT claims');
    }
    return {
      uid,
      email: payload.email.toLowerCase(),
      name: payload.name,
    };
  }
}

class E2EAiAnalyzer implements AiAnalyzer {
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
        distinctiveFeatures: ['silver logo emblem', 'pebbled leather'],
        condition: 'good',
        confidence: 'high' as const,
        uncertaintyNotes: 'Interior contents not visible.',
        structuredSummary: 'Black Fossil pebbled leather bifold wallet.',
        analyzedAt: new Date().toISOString(),
        model: 'gemini-3.5-flash-lite',
        disclaimer: AI_VERIFICATION_DISCLAIMER,
      },
    };
  }
}

class E2EStorageService implements ImageStorageService {
  isConfigured() {
    return true;
  }
  async uploadItemImage(itemType: 'lost' | 'found', itemId: string) {
    return {
      imageUrl: `data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=`,
      storagePath: `items/${itemType}/${itemId}/photo.png`,
    };
  }
  async deleteItemImage() {}
}

const port = Number.parseInt(process.env.E2E_PORT || '8091', 10);
const store = new InMemoryDataStore();

const config: AppConfig = {
  nodeEnv: 'test',
  port,
  allowedOrigins: ['http://localhost:5179', `http://localhost:${port}`],
  geminiApiKey: 'e2e-test-key',
  geminiModel: 'gemini-3.5-flash-lite',
  firebaseProjectId: 'demo-lost-found',
  firebaseStorageBucket: 'demo-lost-found.firebasestorage.app',
  firebaseServiceAccountJson: '',
  viteFirebaseProjectId: 'demo-lost-found',
  viteFirebaseStorageBucket: 'demo-lost-found.firebasestorage.app',
  adminEmails: new Set(['admin@example.com']),
  matchMinScore: 35,
};

const app = createApp({
  config,
  store,
  verifier: new E2ETokenVerifier(),
  ai: new E2EAiAnalyzer(),
  storage: new E2EStorageService(),
  disableRateLimit: true,
});

app.listen(port, '127.0.0.1', () => {
  console.log(`[E2E] Backend listening on http://127.0.0.1:${port}`);
});
