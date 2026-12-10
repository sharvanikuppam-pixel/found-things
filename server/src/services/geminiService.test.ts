import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../config/env';
import { GeminiAiAnalyzer } from './geminiService';

const VALID_AI_PAYLOAD = {
  probableCategory: 'Wallet & Cards',
  objectLabel: 'Leather Bifold Wallet',
  colors: ['black'],
  shape: 'rectangular bifold',
  brand: 'Fossil',
  distinctiveFeatures: ['pebbled texture'],
  condition: 'good',
  confidence: 'high',
  uncertaintyNotes: 'Interior serial tag not visible.',
  structuredSummary: 'Black Fossil pebbled leather bifold wallet.',
};

describe('GeminiAiAnalyzer', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('returns unavailable when GEMINI_API_KEY is missing or placeholder', async () => {
    const base = loadConfig();
    const analyzer = new GeminiAiAnalyzer({
      ...base,
      geminiApiKey: 'your_gemini_api_key_here',
    });

    expect(analyzer.isConfigured()).toBe(false);
    const res = await analyzer.analyzeImage({
      buffer: Buffer.from('img-bytes'),
      mimeType: 'image/png',
    });
    expect(res.status).toBe('unavailable');
    expect(res.analysis).toBeNull();
  });

  it('retries transient 429 errors once, validates JSON strictly, and serves cached hits', async () => {
    vi.useFakeTimers();
    const base = loadConfig();
    const analyzer = new GeminiAiAnalyzer({
      ...base,
      geminiApiKey: 'AIzaTestMockKeyNotReal',
      geminiModel: 'gemini-3.5-flash-lite',
    });

    const generateContent = vi
      .fn()
      .mockRejectedValueOnce(new Error('429 RESOURCE_EXHAUSTED'))
      .mockResolvedValueOnce({ text: JSON.stringify(VALID_AI_PAYLOAD) });

    (analyzer as unknown as { client: { models: { generateContent: typeof generateContent } } }).client = {
      models: { generateContent },
    };

    const promise = analyzer.analyzeImage({
      buffer: Buffer.from('unique-wallet-bytes'),
      mimeType: 'image/webp',
      itemName: 'Wallet',
    });
    await vi.advanceTimersByTimeAsync(1300);
    const first = await promise;

    expect(generateContent).toHaveBeenCalledTimes(2);
    expect(first.status).toBe('completed');
    expect(first.cached).toBe(false);
    expect(first.analysis?.brand).toBe('Fossil');

    // Identical input returns SHA-256 cached entry without another Gemini request
    const second = await analyzer.analyzeImage({
      buffer: Buffer.from('unique-wallet-bytes'),
      mimeType: 'image/webp',
      itemName: ' wallet ',
    });
    expect(generateContent).toHaveBeenCalledTimes(2);
    expect(second.status).toBe('completed');
    expect(second.cached).toBe(true);
    expect(analyzer.getCacheStats().size).toBe(1);
  });

  it('fails gracefully on malformed JSON, Zod schema violations, empty output, and timeouts', async () => {
    const base = loadConfig();
    const analyzer = new GeminiAiAnalyzer(
      { ...base, geminiApiKey: 'AIzaTestMockKeyNotReal' },
      25
    );

    const generateContent = vi
      .fn()
      .mockResolvedValueOnce({ text: '' })
      .mockResolvedValueOnce({ text: '{bad-json' })
      .mockResolvedValueOnce({
        text: JSON.stringify({ ...VALID_AI_PAYLOAD, probableCategory: 'NonExistentCategory' }),
      })
      .mockImplementationOnce(
        () => new Promise(() => undefined) // triggers timeout
      );

    (analyzer as unknown as { client: { models: { generateContent: typeof generateContent } } }).client = {
      models: { generateContent },
    };

    const emptyRes = await analyzer.analyzeImage({
      buffer: Buffer.from('a'),
      mimeType: 'image/png',
    });
    expect(emptyRes.status).toBe('failed');

    const jsonErrRes = await analyzer.analyzeImage({
      buffer: Buffer.from('b'),
      mimeType: 'image/png',
    });
    expect(jsonErrRes.status).toBe('failed');

    const schemaErrRes = await analyzer.analyzeImage({
      buffer: Buffer.from('c'),
      mimeType: 'image/png',
    });
    expect(schemaErrRes.status).toBe('failed');
    expect(schemaErrRes.errorMessage).toContain('structured JSON validation');

    const timeoutRes = await analyzer.analyzeImage({
      buffer: Buffer.from('d'),
      mimeType: 'image/png',
    });
    expect(timeoutRes.status).toBe('failed');
  });
});
