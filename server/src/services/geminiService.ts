import crypto from 'node:crypto';
import { GoogleGenAI, Type } from '@google/genai';
import {
  AI_VERIFICATION_DISCLAIMER,
  ITEM_CATEGORIES,
  aiAnalysisResponseSchema,
  type AiImageAnalysis,
} from '@lost-found/shared';
import type { AppConfig } from '../config/env';
import { logger } from '../utils/logger';

export interface AnalyzeImageInput {
  buffer: Buffer;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  itemName?: string;
  userDescription?: string;
}

export interface AiAnalysisResult {
  status: 'completed' | 'unavailable' | 'failed';
  analysis: AiImageAnalysis | null;
  cached?: boolean;
  errorMessage?: string;
}

export interface AiAnalyzer {
  isConfigured(): boolean;
  analyzeImage(input: AnalyzeImageInput): Promise<AiAnalysisResult>;
}

interface CacheEntry {
  analysis: AiImageAnalysis;
  expiresAt: number;
}

const DEFAULT_TIMEOUT_MS = 15_000;
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_SIZE = 200;

export class GeminiAiAnalyzer implements AiAnalyzer {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly timeoutMs: number;
  private client: GoogleGenAI | null = null;
  private readonly cache = new Map<string, CacheEntry>();

  constructor(config: AppConfig, timeoutMs = DEFAULT_TIMEOUT_MS) {
    this.apiKey = config.geminiApiKey;
    this.model = config.geminiModel;
    this.timeoutMs = timeoutMs;
    const isPlaceholder =
      !this.apiKey || this.apiKey.startsWith('your_');
    if (!isPlaceholder) {
      this.client = new GoogleGenAI({ apiKey: this.apiKey });
    }
  }

  isConfigured(): boolean {
    return Boolean(this.client && this.apiKey && !this.apiKey.startsWith('your_'));
  }

  private buildCacheKey(input: AnalyzeImageInput): string {
    const hash = crypto.createHash('sha256');
    hash.update(this.model);
    hash.update(input.buffer);
    hash.update(input.mimeType);
    hash.update(input.itemName?.trim().toLowerCase() ?? '');
    hash.update(input.userDescription?.trim().toLowerCase() ?? '');
    return hash.digest('hex');
  }

  getCacheStats(): { size: number; maxSize: number; ttlMs: number } {
    const now = Date.now();
    for (const [k, v] of this.cache.entries()) {
      if (now > v.expiresAt) this.cache.delete(k);
    }
    return { size: this.cache.size, maxSize: MAX_CACHE_SIZE, ttlMs: CACHE_TTL_MS };
  }

  private getCached(key: string): AiImageAnalysis | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return entry.analysis;
  }

  private setCached(key: string, analysis: AiImageAnalysis): void {
    if (this.cache.size >= MAX_CACHE_SIZE) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
    this.cache.set(key, {
      analysis,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
  }

  async analyzeImage(input: AnalyzeImageInput): Promise<AiAnalysisResult> {
    if (!this.client) {
      return {
        status: 'unavailable',
        analysis: null,
        errorMessage: 'Gemini API key is not configured on the server.',
      };
    }

    const cacheKey = this.buildCacheKey(input);
    const cached = this.getCached(cacheKey);
    if (cached) {
      return {
        status: 'completed',
        analysis: cached,
        cached: true,
      };
    }

    const prompt = [
      'You are an objective Lost & Found forensic object analyst.',
      'Analyze the provided image carefully and return ONLY valid JSON matching the requested schema.',
      'Rules:',
      '1. Never guess or fabricate a brand if logos/markings are unreadable or absent—set brand to null.',
      '2. Be honest about image quality, occlusion, lighting, or ambiguity in uncertaintyNotes.',
      '3. Set confidence to "low" if the object is blurry, partially visible, or generic; "medium" if recognizable with minor ambiguity; "high" only when features are clearly visible.',
      `4. probableCategory MUST be one of: ${ITEM_CATEGORIES.join(', ')}.`,
      input.itemName ? `User-provided item name (treat as context, verify visually): ${input.itemName}` : '',
      input.userDescription ? `User-provided description (treat as context, verify visually): ${input.userDescription}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const runWithTimeout = async () => {
        const callPromise = this.client!.models.generateContent({
          model: this.model,
          contents: [
            {
              role: 'user',
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType: input.mimeType,
                    data: input.buffer.toString('base64'),
                  },
                },
              ],
            },
          ],
          config: {
            temperature: 0.1,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                probableCategory: {
                  type: Type.STRING,
                  enum: [...ITEM_CATEGORIES],
                },
                objectLabel: { type: Type.STRING },
                colors: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                shape: { type: Type.STRING },
                brand: { type: Type.STRING, nullable: true },
                distinctiveFeatures: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                condition: { type: Type.STRING, nullable: true },
                confidence: {
                  type: Type.STRING,
                  enum: ['high', 'medium', 'low'],
                },
                uncertaintyNotes: { type: Type.STRING },
                structuredSummary: { type: Type.STRING },
              },
              required: [
                'probableCategory',
                'objectLabel',
                'colors',
                'shape',
                'brand',
                'distinctiveFeatures',
                'condition',
                'confidence',
                'uncertaintyNotes',
                'structuredSummary',
              ],
            },
          },
        });

        let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutHandle = setTimeout(
            () => reject(new Error('Gemini API request timed out.')),
            this.timeoutMs
          );
        });

        try {
          return await Promise.race([callPromise, timeoutPromise]);
        } finally {
          if (timeoutHandle) clearTimeout(timeoutHandle);
        }
      };

      let response;
      try {
        response = await runWithTimeout();
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        const isTransient =
          msg.includes('503') ||
          msg.includes('429') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('RESOURCE_EXHAUSTED');
        if (isTransient) {
          await new Promise((r) => setTimeout(r, 1200));
          response = await runWithTimeout();
        } else {
          throw firstErr;
        }
      }

      const rawText = response.text;
      if (!rawText) {
        return {
          status: 'failed',
          analysis: null,
          errorMessage: 'Gemini returned an empty response.',
        };
      }

      const parsedJson = JSON.parse(rawText) as unknown;
      const validated = aiAnalysisResponseSchema.safeParse(parsedJson);
      if (!validated.success) {
        return {
          status: 'failed',
          analysis: null,
          errorMessage: 'Gemini response failed structured JSON validation.',
        };
      }

      const analysis: AiImageAnalysis = {
        ...validated.data,
        analyzedAt: new Date().toISOString(),
        model: this.model,
        disclaimer: AI_VERIFICATION_DISCLAIMER,
      };

      this.setCached(cacheKey, analysis);

      return {
        status: 'completed',
        analysis,
        cached: false,
      };
    } catch (err) {
      logger.warn('Gemini image analysis failed', {
        reason: err instanceof Error ? err.message : String(err),
      });
      return {
        status: 'failed',
        analysis: null,
        errorMessage: 'AI image analysis could not be completed at this time.',
      };
    }
  }
}
