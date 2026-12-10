import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnrichedMatchView, PublicItemReport } from '@lost-found/shared';
import { api, ApiError } from '../lib/api';
import { MatchesPage } from './MatchesPage';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    firebaseUser: { uid: 'u-lost' },
    profile: { uid: 'u-lost', email: 'lost@example.com', displayName: 'Owner', role: 'user' },
    refreshUnreadCount: vi.fn(),
  }),
}));

const lostItem: PublicItemReport = {
  id: 'lost-1',
  type: 'lost',
  reporterId: 'u-lost',
  reporterName: 'Owner',
  itemName: 'Matte Black Ridge Wallet',
  category: 'Wallet & Cards',
  description: 'Lost slim wallet near food court.',
  eventDateTime: '2026-06-01T10:00:00.000Z',
  location: { areaLabel: 'Student Union' },
  contactPreference: 'in_app_only',
  isSensitiveOrValuable: true,
  aiAnalysisStatus: 'skipped',
  status: 'matched',
  createdAt: '2026-06-01T10:05:00.000Z',
  updatedAt: '2026-06-01T10:05:00.000Z',
};

const foundItem: PublicItemReport = {
  ...lostItem,
  id: 'found-1',
  type: 'found',
  reporterId: 'u-finder',
  reporterName: 'Finder',
  itemName: 'Black Metal Cardholder',
  location: { areaLabel: 'Student Union', locationRedacted: true },
};

const sampleMatch: EnrichedMatchView = {
  match: {
    id: 'lost-1__found-1',
    lostItemId: 'lost-1',
    foundItemId: 'found-1',
    lostReporterId: 'u-lost',
    foundReporterId: 'u-finder',
    score: 86,
    confidenceLevel: 'high',
    matchingCharacteristics: ['Category Wallet & Cards', 'Color black'],
    differences: ['Exact corner scratch unconfirmed'],
    explanation: 'Strong category, color, and Student Union proximity match.',
    disclaimer: 'AI similarity never verifies ownership.',
    dimensionScores: {
      category: 1,
      descriptionSimilarity: 0.85,
      imageCharacteristics: 0.8,
      color: 1,
      brand: 0.5,
      locationProximity: 0.95,
      timeDifference: 0.9,
    },
    status: 'potential',
    createdAt: '2026-06-01T10:15:00.000Z',
    updatedAt: '2026-06-01T10:15:00.000Z',
  },
  lostItem,
  foundItem,
};

describe('MatchesPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders weighted breakdown, customizes weights & re-scores, and opens ClaimModal', async () => {
    vi.spyOn(api, 'listMatches').mockResolvedValue({ matches: [sampleMatch] });
    const evalSpy = vi.spyOn(api, 'evaluateMatches').mockResolvedValue({ matches: [sampleMatch] });

    render(
      <MemoryRouter>
        <MatchesPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('86% Match')).toBeInTheDocument();
    });
    expect(screen.getByText(/Weighted Dimension Breakdown/i)).toBeInTheDocument();

    // Open weight tuner, tweak Category slider, reset, and re-score
    fireEvent.click(screen.getByRole('button', { name: /Customize Weights/i }));
    const catSlider = screen.getByLabelText('Category');
    fireEvent.change(catSlider, { target: { value: '0.4' } });
    expect(screen.getByText('40%')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Re-score' }));
    await waitFor(() => {
      expect(evalSpy).toHaveBeenCalledWith(
        'lost-1',
        expect.objectContaining({ category: 0.4 })
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Reset Defaults' }));

    // Open Request Ownership Verification dialog
    fireEvent.click(
      screen.getByRole('button', { name: /Request Ownership Verification/i })
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('displays error banner when matches fail to load and empty state when none exist', async () => {
    vi.spyOn(api, 'listMatches')
      .mockRejectedValueOnce(new ApiError(500, 'FAIL', 'Match engine offline.'))
      .mockResolvedValueOnce({ matches: [] });

    render(
      <MemoryRouter>
        <MatchesPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Match engine offline.');
    });

    fireEvent.click(screen.getByRole('button', { name: /Refresh Matches/i }));
    await waitFor(() => {
      expect(screen.getByText('No potential matches detected yet')).toBeInTheDocument();
    });
  });
});
