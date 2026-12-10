import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from './App';
import { AuthProvider } from './context/AuthContext';

describe('Lost & Found Detective Frontend', () => {
  it('renders accessible landing page navigation, live telemetry, and primary actions', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () =>
          JSON.stringify({
            stats: {
              totalReports: 12,
              lostItems: 7,
              foundItems: 5,
              potentialMatches: 4,
              recoveredItems: 3,
            },
            items: [],
          }),
      })
    );

    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(
      screen.getByRole('link', { name: /skip to main content/i })
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Lost & Found Detective/i).length).toBeGreaterThan(0);
    expect(
      screen.getAllByRole('link', { name: /report lost item/i }).length
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByRole('link', { name: /report found item/i }).length
    ).toBeGreaterThan(0);
    expect(
      screen.getByRole('heading', { name: /how lost & found detective works/i })
    ).toBeInTheDocument();

    expect(await screen.findByText('12')).toBeInTheDocument();
  });

  it('redirects unauthenticated visitors from protected routes to sign in', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(
      await screen.findByRole('heading', { name: /sign in to your account/i })
    ).toBeInTheDocument();
  });

  it('renders Browse Reports page with accessible filter controls and pagination', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () =>
          JSON.stringify({
            items: [
              {
                id: 'item-1',
                type: 'found',
                reporterId: 'u2',
                reporterName: 'Finder',
                itemName: 'Silver Keyring',
                category: 'Keys',
                description: 'Found set of 3 silver keys with blue tag.',
                eventDateTime: '2026-12-09T10:00:00.000Z',
                location: { areaLabel: 'Main Station', locationRedacted: true },
                contactPreference: 'in_app_only',
                isSensitiveOrValuable: true,
                aiAnalysisStatus: 'skipped',
                status: 'active',
                createdAt: '2026-12-09T10:05:00.000Z',
                updatedAt: '2026-12-09T10:05:00.000Z',
              },
            ],
            pagination: {
              page: 1,
              limit: 9,
              total: 10,
              totalPages: 2,
              hasMore: true,
            },
          }),
      })
    );

    render(
      <MemoryRouter initialEntries={['/browse']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: /browse lost & found reports/i })
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { level: 2, name: /silver keyring/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: /report pages/i })).toBeInTheDocument();
  });
});
