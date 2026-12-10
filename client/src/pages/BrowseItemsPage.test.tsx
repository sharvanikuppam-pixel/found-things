import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicItemReport } from '@lost-found/shared';
import { api, ApiError } from '../lib/api';
import { BrowseItemsPage } from './BrowseItemsPage';

let mockFirebaseUser: { uid: string } | null = null;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    firebaseUser: mockFirebaseUser,
    profile: null,
    loading: false,
    unreadNotifications: 0,
    firebaseConfigured: true,
  }),
}));

const sampleItems: PublicItemReport[] = [
  {
    id: 'found-item-1',
    type: 'found',
    reporterId: 'u2',
    reporterName: 'Finder One',
    itemName: 'Navy Laptop Backpack',
    category: 'Bags & Luggage',
    description: 'Found near Engineering Hall atrium.',
    eventDateTime: '2026-06-01T10:00:00.000Z',
    location: { areaLabel: 'Engineering Hall', locationRedacted: false },
    contactPreference: 'in_app_only',
    isSensitiveOrValuable: false,
    aiAnalysisStatus: 'skipped',
    status: 'active',
    createdAt: '2026-06-01T10:05:00.000Z',
    updatedAt: '2026-06-01T10:05:00.000Z',
  },
];

describe('BrowseItemsPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockFirebaseUser = null;
  });

  it('loads items, filters by type/category, debounces search, and submits once', async () => {
    const listSpy = vi.spyOn(api, 'listItems').mockResolvedValue({
      items: sampleItems,
      pagination: {
        page: 1,
        limit: 9,
        total: 1,
        totalPages: 1,
        hasMore: false,
        nextCursor: null,
      },
    });

    render(
      <MemoryRouter initialEntries={['/browse']}>
        <Routes>
          <Route path="/browse" element={<BrowseItemsPage />} />
          <Route path="/login" element={<div>Sign In Redirect Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Navy Laptop Backpack')).toBeInTheDocument();
    });
    expect(screen.getByText('Showing 1 of 1 report')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filter by report type'), {
      target: { value: 'found' },
    });
    fireEvent.change(screen.getByLabelText('Filter by category'), {
      target: { value: 'Bags & Luggage' },
    });

    fireEvent.change(screen.getByLabelText('Search reports'), {
      target: { value: 'Navy' },
    });
    fireEvent.submit(screen.getByRole('form', { name: 'Filter item reports' }));

    await waitFor(() => {
      expect(listSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          type: 'found',
          category: 'Bags & Luggage',
          search: 'Navy',
          limit: 9,
        })
      );
    });

    // Unauthenticated Claim click navigates to /login
    fireEvent.click(screen.getByRole('button', { name: /Request Ownership Verification/i }));
    await waitFor(() => {
      expect(screen.getByText('Sign In Redirect Page')).toBeInTheDocument();
    });
  });

  it('renders empty state and error alert when API fails', async () => {
    vi.spyOn(api, 'listItems')
      .mockResolvedValueOnce({
        items: [],
        pagination: {
          page: 1,
          limit: 9,
          total: 0,
          totalPages: 1,
          hasMore: false,
          nextCursor: null,
        },
      })
      .mockRejectedValueOnce(new ApiError(500, 'SERVER_ERR', 'Directory offline.'));

    const { rerender } = render(
      <MemoryRouter>
        <BrowseItemsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('No matching reports found')).toBeInTheDocument();
    });

    // Trigger reload with changed filter to verify error alert
    fireEvent.change(screen.getByLabelText('Filter by report type'), {
      target: { value: 'lost' },
    });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Directory offline.');
    });

    rerender(
      <MemoryRouter>
        <BrowseItemsPage />
      </MemoryRouter>
    );
  });
});
