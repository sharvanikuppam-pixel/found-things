import { describe, expect, it } from 'vitest';
import {
  AI_VERIFICATION_DISCLAIMER,
  MATCH_DISCLAIMER,
  type ItemReport,
} from '@lost-found/shared';
import { evaluateMatch, normalizeWeights } from './matchingEngine';

function makeItem(overrides: Partial<ItemReport>): ItemReport {
  return {
    id: 'item-1',
    type: 'lost',
    reporterId: 'user-1',
    reporterName: 'Alex Rivera',
    itemName: 'Navy Sony Wireless Headphones',
    category: 'Electronics',
    description: 'Over-ear Sony WH-1000XM5 noise cancelling headphones in navy blue case.',
    identifyingCharacteristics: 'Small scratch on left earcup, braided USB-C cable inside case.',
    eventDateTime: '2026-12-09T10:00:00.000Z',
    location: {
      areaLabel: 'Central Library 2nd Floor',
      exactSpot: 'Quiet Study Desk 14',
      latitude: 37.7749,
      longitude: -122.4194,
    },
    contactPreference: 'in_app_only',
    isSensitiveOrValuable: true,
    aiAnalysisStatus: 'completed',
    aiAnalysis: {
      probableCategory: 'Electronics',
      objectLabel: 'Over-ear wireless headphones',
      colors: ['navy', 'black'],
      shape: 'curved headband with oval earcups',
      brand: 'Sony',
      distinctiveFeatures: ['matte finish', 'padded headband', 'zippered case'],
      condition: 'good with minor wear',
      confidence: 'high',
      uncertaintyNotes: 'Model number cannot be confirmed from exterior photo alone.',
      structuredSummary: 'Navy Sony over-ear wireless headphones with zippered case.',
      analyzedAt: '2026-12-09T10:05:00.000Z',
      model: 'gemini-2.5-flash',
      disclaimer: AI_VERIFICATION_DISCLAIMER,
    },
    status: 'active',
    createdAt: '2026-12-09T10:10:00.000Z',
    updatedAt: '2026-12-09T10:10:00.000Z',
    ...overrides,
  };
}

describe('Intelligent Matching Engine', () => {
  it('assigns a high explainable score for strongly aligned lost and found items', () => {
    const lost = makeItem({ id: 'lost-1', type: 'lost', reporterId: 'user-lost' });
    const found = makeItem({
      id: 'found-1',
      type: 'found',
      reporterId: 'user-found',
      itemName: 'Found Sony Blue Headphones',
      description: 'Found over-ear Sony headphones in a blue zippered case at the library.',
      identifyingCharacteristics: 'Minor scuff on left cup',
      eventDateTime: '2026-12-09T13:30:00.000Z',
      location: {
        areaLabel: 'Central Library Reading Room',
        latitude: 37.7751,
        longitude: -122.4192,
      },
    });

    const result = evaluateMatch(lost, found);

    expect(result.score).toBeGreaterThanOrEqual(75);
    expect(result.score).toBeLessThanOrEqual(100);
    expect(result.confidenceLevel).toBe('high');
    expect(result.dimensionScores.category).toBe(1);
    expect(result.dimensionScores.brand).toBe(1);
    expect(result.dimensionScores.locationProximity).toBeGreaterThanOrEqual(0.85);
    expect(result.dimensionScores.timeDifference).toBe(1);
    expect(result.matchingCharacteristics.length).toBeGreaterThanOrEqual(4);
    expect(result.disclaimer).toBe(MATCH_DISCLAIMER);
    expect(result.explanation).toContain('does not confirm ownership');
  });

  it('penalizes brand, category, and color mismatches accurately', () => {
    const lost = makeItem({ id: 'lost-2', type: 'lost' });
    const found = makeItem({
      id: 'found-2',
      type: 'found',
      reporterId: 'user-found',
      itemName: 'Red Leather Wallet',
      category: 'Wallet & Cards',
      description: 'Red Coach bifold leather wallet found near metro entrance.',
      identifyingCharacteristics: 'Gold clasp',
      location: {
        areaLabel: 'Airport Terminal 3',
        latitude: 37.6213,
        longitude: -122.379,
      },
      aiAnalysis: {
        probableCategory: 'Wallet & Cards',
        objectLabel: 'Bifold leather wallet',
        colors: ['red'],
        shape: 'rectangular folded',
        brand: 'Coach',
        distinctiveFeatures: ['gold clasp'],
        condition: 'good',
        confidence: 'high',
        uncertaintyNotes: 'None',
        structuredSummary: 'Red Coach bifold wallet',
        analyzedAt: '2026-12-09T14:00:00.000Z',
        model: 'gemini-2.5-flash',
        disclaimer: AI_VERIFICATION_DISCLAIMER,
      },
    });

    const result = evaluateMatch(lost, found);

    expect(result.score).toBeLessThan(25);
    expect(result.confidenceLevel).toBe('low');
    expect(result.dimensionScores.category).toBe(0);
    expect(result.dimensionScores.brand).toBe(0);
    expect(result.dimensionScores.color).toBe(0);
    expect(result.differences.some((d) => d.includes('Different categories'))).toBe(true);
    expect(result.differences.some((d) => d.includes('Brand mismatch'))).toBe(true);
  });

  it('caps score when item was found significantly before it was reported lost', () => {
    const lost = makeItem({
      id: 'lost-time',
      eventDateTime: '2026-12-10T10:00:00.000Z',
    });
    const found = makeItem({
      id: 'found-time',
      type: 'found',
      reporterId: 'user-found',
      eventDateTime: '2026-12-02T10:00:00.000Z', // 8 days earlier!
    });

    const result = evaluateMatch(lost, found);

    expect(result.dimensionScores.timeDifference).toBe(0);
    expect(result.score).toBeLessThanOrEqual(30);
    expect(result.confidenceLevel).toBe('low');
    expect(result.differences.some((d) => d.includes('Timeline conflict'))).toBe(true);
  });

  it('normalizes arbitrary positive custom weights to 0-100 scale', () => {
    const normalized = normalizeWeights({
      category: 10,
      descriptionSimilarity: 10,
      imageCharacteristics: 0,
      color: 0,
      brand: 0,
      locationProximity: 0,
      timeDifference: 0,
    });

    expect(normalized.category).toBeCloseTo(0.5);
    expect(normalized.descriptionSimilarity).toBeCloseTo(0.5);

    const lost = makeItem({ id: 'l1' });
    const found = makeItem({ id: 'f1', type: 'found', reporterId: 'user-2' });
    const result = evaluateMatch(lost, found, {
      category: 5,
      descriptionSimilarity: 5,
      imageCharacteristics: 5,
      color: 5,
      brand: 5,
      locationProximity: 5,
      timeDifference: 5,
    });

    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(100);
  });

  it('handles missing AI images, missing coordinates, and related categories cleanly', () => {
    const lost = makeItem({
      id: 'lost-no-img',
      category: 'Wallet & Cards',
      aiAnalysis: null,
      aiAnalysisStatus: 'skipped',
      location: { areaLabel: 'Main Campus Student Union' },
    });
    const found = makeItem({
      id: 'found-no-img',
      type: 'found',
      reporterId: 'user-other',
      category: 'Documents & IDs',
      itemName: 'Student ID Card Holder',
      description: 'Found card holder with Sony earpieces and ID card at Student Union.',
      identifyingCharacteristics: 'Blue sticker',
      aiAnalysis: null,
      aiAnalysisStatus: 'skipped',
      location: { areaLabel: 'Student Union Hall' },
    });

    const result = evaluateMatch(lost, found);
    expect(result.dimensionScores.imageCharacteristics).toBe(0);
    expect(result.dimensionScores.category).toBe(0.4);
    expect(result.differences).toContain('Neither report includes an analyzed photograph');
    expect(result.score).toBeGreaterThan(20);
  });

  it('handles invalid timestamps and empty/missing brand or color attributes gracefully', () => {
    const lost = makeItem({
      id: 'lost-invalid-ts',
      itemName: 'Generic Metal Flask',
      description: 'Dented bottle left on bench.',
      identifyingCharacteristics: 'Small dent',
      eventDateTime: 'not-a-valid-date',
      aiAnalysis: null,
      aiAnalysisStatus: 'skipped',
      location: { areaLabel: 'West Courtyard' },
    });
    const found = makeItem({
      id: 'found-invalid-ts',
      type: 'found',
      reporterId: 'user-other',
      itemName: 'Metal Water Bottle',
      description: 'Found dented metal bottle on bench.',
      identifyingCharacteristics: 'Dent on bottom',
      eventDateTime: 'invalid-date',
      aiAnalysis: null,
      aiAnalysisStatus: 'skipped',
      location: { areaLabel: 'East Courtyard' },
    });

    const result = evaluateMatch(lost, found);
    expect(result.dimensionScores.timeDifference).toBe(0.3);
    expect(result.dimensionScores.color).toBe(0.35);
    expect(result.dimensionScores.brand).toBe(0.35);
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(100);
  });
});
