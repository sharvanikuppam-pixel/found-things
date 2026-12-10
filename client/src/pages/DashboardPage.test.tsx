import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicItemReport, SanitizedClaimView } from '@lost-found/shared';
import { api, ApiError } from '../lib/api';
import { DashboardPage } from './DashboardPage';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    profile: {
      uid: 'u1',
      email: 'sam@example.com',
      displayName: 'Sam Owner',
      role: 'user',
    },
    firebaseUser: { uid: 'u1' },
    loading: false,
    unreadNotifications: 1,
    firebaseConfigured: true,
  }),
}));

const myReport: PublicItemReport = {
  id: 'lost-55',
  type: 'lost',
  reporterId: 'u1',
  reporterName: 'Sam Owner',
  itemName: 'Silver Kindle Paperwhite',
  category: 'Electronics',
  description: 'Left on shuttle bus seat 4.',
  eventDateTime: '2026-06-01T08:00:00.000Z',
  location: { areaLabel: 'Campus Shuttle' },
  contactPreference: 'in_app_only',
  isSensitiveOrValuable: true,
  aiAnalysisStatus: 'skipped',
  status: 'active',
  createdAt: '2026-06-01T08:10:00.000Z',
  updatedAt: '2026-06-01T08:10:00.000Z',
};

const myClaim: SanitizedClaimView = {
  id: 'claim-88',
  foundItemId: 'found-77',
  foundItemSummary: {
    itemName: 'Kindle E-Reader',
    category: 'Electronics',
    areaLabel: 'Shuttle Depot',
    status: 'under_review',
  },
  claimantId: 'u1',
  claimantName: 'Sam Owner',
  status: 'pending',
  privateVerificationDetails: 'Stickers on back sleeve',
  createdAt: '2026-06-01T09:00:00.000Z',
  updatedAt: '2026-06-01T09:00:00.000Z',
};

describe('DashboardPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('displays personal KPIs, reports, and claims, and archives active reports', async () => {
    vi.spyOn(api, 'listItems').mockResolvedValue({
      items: [myReport],
      pagination: {
        page: 1,
        limit: 12,
        total: 1,
        totalPages: 1,
        hasMore: false,
        nextCursor: null,
      },
    });
    vi.spyOn(api, 'listMatches').mockResolvedValue({ matches: [] });
    vi.spyOn(api, 'listMyClaims').mockResolvedValue({ claims: [myClaim] });
    const updateSpy = vi
      .spyOn(api, 'updateItemStatus')
      .mockResolvedValue({ item: { ...myReport, status: 'archived' } });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Silver Kindle Paperwhite')).toBeInTheDocument();
    });
    expect(screen.getByText('Welcome, Sam Owner')).toBeInTheDocument();
    expect(screen.getByText('Kindle E-Reader')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Archive/i }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('lost-55', 'archived');
    });
  });

  it('renders error alert when workspace loading fails', async () => {
    vi.spyOn(api, 'listItems').mockRejectedValue(
      new ApiError(503, 'DB_DOWN', 'Workspace temporarily unavailable.')
    );
    vi.spyOn(api, 'listMatches').mockResolvedValue({ matches: [] });
    vi.spyOn(api, 'listMyClaims').mockResolvedValue({ claims: [] });

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Workspace temporarily unavailable.'
      );
    });
  });
});
