import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { EnrichedMatchView, PublicItemReport } from '@lost-found/shared';
import { ReportSuccessView } from './ReportSuccessView';

const sampleItem: PublicItemReport = {
  id: 'item-101',
  type: 'lost',
  reporterId: 'user-1',
  reporterName: 'Sam',
  itemName: 'Silver Sony Headphones',
  category: 'Electronics',
  description: 'Over-ear wireless headphones left on 2nd floor quiet study desk.',
  eventDateTime: '2026-06-01T14:00:00.000Z',
  location: { areaLabel: 'Main Library' },
  contactPreference: 'in_app_only',
  isSensitiveOrValuable: true,
  aiAnalysisStatus: 'completed',
  aiAnalysis: {
    probableCategory: 'Electronics',
    objectLabel: 'Headphones',
    colors: ['silver'],
    shape: 'Over-ear headphones',
    brand: 'Sony',
    distinctiveFeatures: ['matte finish'],
    condition: 'good',
    structuredSummary: 'Silver Sony over-ear wireless headphones.',
    confidence: 'high',
    uncertaintyNotes: 'Exact model number not printed on earcup.',
    analyzedAt: '2026-06-01T14:04:00.000Z',
    model: 'gemini-3.5-flash-lite',
    disclaimer: 'AI analysis assists discovery only and never verifies ownership.',
  },
  status: 'matched',
  createdAt: '2026-06-01T14:05:00.000Z',
  updatedAt: '2026-06-01T14:05:00.000Z',
};

const sampleMatch: EnrichedMatchView = {
  match: {
    id: 'item-101__found-202',
    lostItemId: 'item-101',
    foundItemId: 'found-202',
    lostReporterId: 'user-1',
    foundReporterId: 'user-2',
    score: 91,
    confidenceLevel: 'high',
    matchingCharacteristics: ['Category Electronics', 'Same color silver'],
    differences: [],
    explanation: 'Strong category, color, brand, and proximity alignment.',
    disclaimer: 'High similarity is not proof of ownership.',
    dimensionScores: {
      category: 1,
      descriptionSimilarity: 0.88,
      imageCharacteristics: 0.9,
      color: 1,
      brand: 1,
      locationProximity: 0.92,
      timeDifference: 0.85,
    },
    status: 'potential',
    createdAt: '2026-06-01T14:06:00.000Z',
    updatedAt: '2026-06-01T14:06:00.000Z',
  },
  lostItem: sampleItem,
  foundItem: { ...sampleItem, id: 'found-202', type: 'found' },
};

describe('ReportSuccessView', () => {
  it('renders Gemini Vision analysis, workflow trace, and high-score match summary', () => {
    render(
      <MemoryRouter>
        <ReportSuccessView
          type="lost"
          item={sampleItem}
          matchesCreated={[sampleMatch]}
          workflowTrace={[
            {
              agent: 'ImageAnalysisAgent',
              status: 'completed',
              summary: 'Extracted silver Sony headphones.',
            },
            {
              agent: 'MatchingAgent',
              status: 'completed',
              summary: 'Evaluated 1 found candidate.',
            },
          ]}
        />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: 'Lost Item Report Published' })
    ).toBeInTheDocument();
    expect(screen.getByText(/Gemini Vision Analysis \(high confidence\)/)).toBeInTheDocument();
    expect(
      screen.getByText(/AI analysis assists discovery only and never verifies ownership/)
    ).toBeInTheDocument();
    expect(screen.getByText(/ImageAnalysisAgent:/)).toBeInTheDocument();
    expect(screen.getByText(/91%/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View Match Results' })).toHaveAttribute(
      'href',
      '/matches'
    );
  });

  it('renders found-item heading and empty-match notification fallback when no matches exceed threshold', () => {
    render(
      <MemoryRouter>
        <ReportSuccessView
          type="found"
          item={{ ...sampleItem, type: 'found', aiAnalysis: undefined }}
          matchesCreated={[]}
        />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: 'Found Item Report Published' })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/No immediate matches exceeded the confidence threshold yet/)
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Dashboard' })).toHaveAttribute(
      'href',
      '/dashboard'
    );
  });
});
