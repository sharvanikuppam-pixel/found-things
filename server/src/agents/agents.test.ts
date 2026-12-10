import { describe, expect, it, vi } from 'vitest';
import {
  AI_VERIFICATION_DISCLAIMER,
  type ItemReport,
} from '@lost-found/shared';
import type { AiAnalyzer } from '../services/geminiService';
import { GeminiAiAnalyzer } from '../services/geminiService';
import { loadConfig } from '../config/env';
import { InMemoryDataStore } from '../test/inMemoryStore';
import { ImageAnalysisAgent } from './imageAnalysisAgent';
import { ItemClassificationAgent } from './itemClassificationAgent';
import { MatchingAgent } from './matchingAgent';

const SAMPLE_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

function makeBaseItem(overrides: Partial<ItemReport>): ItemReport {
  return {
    id: 'item-a',
    type: 'lost',
    reporterId: 'u1',
    reporterName: 'User 1',
    itemName: 'Ray-Ban Sunglasses',
    category: 'Eyewear',
    description: 'Black Wayfarer sunglasses in brown case.',
    identifyingCharacteristics: 'Small chip near hinge.',
    eventDateTime: '2026-12-09T10:00:00.000Z',
    location: { areaLabel: 'North Quad' },
    contactPreference: 'in_app_only',
    isSensitiveOrValuable: false,
    aiAnalysisStatus: 'skipped',
    status: 'active',
    createdAt: '2026-12-09T10:05:00.000Z',
    updatedAt: '2026-12-09T10:05:00.000Z',
    ...overrides,
  };
}

describe('Agentic Workflow Components', () => {
  it('ImageAnalysisAgent skips gracefully without image and surfaces cached completions', async () => {
    const analyzeMock = vi.fn().mockResolvedValue({
      status: 'completed',
      cached: true,
      analysis: {
        probableCategory: 'Eyewear',
        objectLabel: 'Black sunglasses',
        colors: ['black'],
        shape: 'rectangular frame',
        brand: 'Ray-Ban',
        distinctiveFeatures: ['dark lenses'],
        condition: 'good',
        confidence: 'high',
        uncertaintyNotes: 'Minor reflection on lenses.',
        structuredSummary: 'Black Ray-Ban sunglasses.',
        analyzedAt: '2026-12-09T10:00:00.000Z',
        model: 'gemini-3.5-flash-lite',
        disclaimer: AI_VERIFICATION_DISCLAIMER,
      },
    });

    const ai: AiAnalyzer = {
      isConfigured: () => true,
      analyzeImage: analyzeMock,
    };

    const agent = new ImageAnalysisAgent(ai);

    const skipped = await agent.run({ image: null });
    expect(skipped.status).toBe('skipped');
    expect(analyzeMock).not.toHaveBeenCalled();

    const completed = await agent.run({
      image: { buffer: SAMPLE_PNG, mimeType: 'image/png', extension: 'png' },
      itemName: 'Sunglasses',
    });
    expect(completed.status).toBe('completed');
    expect(completed.cached).toBe(true);
    expect(completed.trace.summary).toContain('Cache hit');
  });

  it('ItemClassificationAgent refines Other category when AI confidence is medium/high and enforces sensitivity', () => {
    const classifier = new ItemClassificationAgent();

    const refined = classifier.run({
      userCategory: 'Other',
      userSensitiveFlag: false,
      aiAnalysis: {
        probableCategory: 'Wallet & Cards',
        objectLabel: 'Leather wallet',
        colors: ['brown'],
        shape: 'bifold',
        brand: null,
        distinctiveFeatures: ['card slots'],
        condition: 'good',
        confidence: 'high',
        uncertaintyNotes: 'No brand visible.',
        structuredSummary: 'Brown bifold leather wallet.',
        analyzedAt: '2026-12-09T10:00:00.000Z',
        model: 'gemini-3.5-flash-lite',
        disclaimer: AI_VERIFICATION_DISCLAIMER,
      },
    });

    expect(refined.resolvedCategory).toBe('Wallet & Cards');
    expect(refined.isSensitiveOrValuable).toBe(true);

    // Low confidence AI should NOT override explicit user category
    const lowConf = classifier.run({
      userCategory: 'Other',
      userSensitiveFlag: false,
      aiAnalysis: {
        probableCategory: 'Electronics',
        objectLabel: 'Blurry dark shape',
        colors: ['black'],
        shape: 'rectangle',
        brand: null,
        distinctiveFeatures: [],
        condition: null,
        confidence: 'low',
        uncertaintyNotes: 'Image too blurry to classify reliably.',
        structuredSummary: 'Unclear dark rectangular object.',
        analyzedAt: '2026-12-09T10:00:00.000Z',
        model: 'gemini-3.5-flash-lite',
        disclaimer: AI_VERIFICATION_DISCLAIMER,
      },
    });

    expect(lowConf.resolvedCategory).toBe('Other');
    expect(lowConf.isSensitiveOrValuable).toBe(false);
  });

  it('MatchingAgent pre-filters incompatible categories and impossible timelines', async () => {
    const store = new InMemoryDataStore();
    const lost = makeBaseItem({ id: 'lost-1', type: 'lost', reporterId: 'u1' });
    const compatibleFound = makeBaseItem({
      id: 'found-ok',
      type: 'found',
      reporterId: 'u2',
      itemName: 'Found Ray-Ban Black Sunglasses',
      description: 'Found black Wayfarer Ray-Ban sunglasses near North Quad.',
      eventDateTime: '2026-12-09T11:00:00.000Z',
    });
    const wrongCategoryFound = makeBaseItem({
      id: 'found-wrong-cat',
      type: 'found',
      reporterId: 'u3',
      category: 'Sports & Outdoors',
      itemName: 'Basketball',
      description: 'Orange basketball',
    });
    const impossibleTimelineFound = makeBaseItem({
      id: 'found-too-early',
      type: 'found',
      reporterId: 'u4',
      eventDateTime: '2026-11-20T10:00:00.000Z',
    });

    await store.createItem(lost);
    await store.createItem(compatibleFound);
    await store.createItem(wrongCategoryFound);
    await store.createItem(impossibleTimelineFound);

    const agent = new MatchingAgent(store, 35);
    const result = await agent.runForItem(lost);

    expect(result.evaluatedCount).toBe(1);
    expect(result.skippedCount).toBe(2);
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0].foundItemId).toBe('found-ok');
  });

  it('GeminiAiAnalyzer deduplicates identical image calls via SHA-256 cache and handles timeouts honestly', async () => {
    const analyzer = new GeminiAiAnalyzer({
      ...loadConfig(),
      geminiApiKey: 'test-key-for-unit',
    });

    const validJson = JSON.stringify({
      probableCategory: 'Eyewear',
      objectLabel: 'Black sunglasses',
      colors: ['black'],
      shape: 'rectangular',
      brand: null,
      distinctiveFeatures: ['matte frame'],
      condition: 'good',
      confidence: 'medium',
      uncertaintyNotes: 'No brand logo readable.',
      structuredSummary: 'Black matte rectangular sunglasses.',
    });

    const generateContent = vi.fn().mockResolvedValue({ text: validJson });
    (analyzer as unknown as { client: { models: { generateContent: typeof generateContent } } }).client =
      { models: { generateContent } };

    const first = await analyzer.analyzeImage({
      buffer: SAMPLE_PNG,
      mimeType: 'image/png',
      itemName: 'Sunglasses',
    });
    const second = await analyzer.analyzeImage({
      buffer: SAMPLE_PNG,
      mimeType: 'image/png',
      itemName: 'Sunglasses',
    });

    expect(first.status).toBe('completed');
    expect(first.cached).toBe(false);
    expect(second.status).toBe('completed');
    expect(second.cached).toBe(true);
    expect(generateContent).toHaveBeenCalledTimes(1);

    // Timeout simulation returns honest failed status without throwing
    const fastTimeoutAnalyzer = new GeminiAiAnalyzer(
      { ...loadConfig(), geminiApiKey: 'test-key-timeout' },
      15
    );
    (
      fastTimeoutAnalyzer as unknown as {
        client: { models: { generateContent: () => Promise<unknown> } };
      }
    ).client = {
      models: {
        generateContent: () => new Promise(() => undefined),
      },
    };

    const timedOut = await fastTimeoutAnalyzer.analyzeImage({
      buffer: SAMPLE_PNG,
      mimeType: 'image/png',
    });
    expect(timedOut.status).toBe('failed');
    expect(timedOut.analysis).toBeNull();
  });
});
