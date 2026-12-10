import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import axe from 'axe-core';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppRoutes } from './App';
import { ClaimModal } from './components/ClaimModal';
import { AuthProvider } from './context/AuthContext';
import { AdminClaimsTab } from './components/admin/AdminClaimsTab';
import { ReportItemPage } from './pages/ReportItemPage';
import { MatchesPage } from './pages/MatchesPage';
import { DashboardPage } from './pages/DashboardPage';
import { NotificationsPage } from './pages/NotificationsPage';

async function expectNoAxeViolations(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: {
      // JSDOM does not render real stylesheets/canvas for pixel contrast calculation;
      // contrast is verified via Playwright + @axe-core/playwright in Chromium.
      'color-contrast': { enabled: false },
    },
  });
  expect(results.violations).toEqual([]);
}

describe('WCAG 2.2 AA Accessibility & Focus Trap Verification', () => {
  it('passes axe-core checks on LandingPage and BrowseItemsPage', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () =>
          JSON.stringify({
            stats: {
              totalReports: 5,
              lostItems: 3,
              foundItems: 2,
              potentialMatches: 1,
              recoveredItems: 1,
            },
            items: [
              {
                id: 'found-a11y-1',
                type: 'found',
                reporterId: 'u2',
                reporterName: 'Finder',
                itemName: 'Blue Umbrella',
                category: 'Other',
                description: 'Blue umbrella left near auditorium entrance.',
                eventDateTime: '2026-12-09T10:00:00.000Z',
                location: { areaLabel: 'Main Auditorium', locationRedacted: false },
                contactPreference: 'in_app_only',
                isSensitiveOrValuable: false,
                aiAnalysisStatus: 'skipped',
                status: 'active',
                createdAt: '2026-12-09T10:05:00.000Z',
                updatedAt: '2026-12-09T10:05:00.000Z',
              },
            ],
            pagination: {
              page: 1,
              limit: 9,
              total: 1,
              totalPages: 1,
              hasMore: false,
              nextCursor: null,
            },
          }),
      })
    );

    const landing = render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );
    await screen.findByText('5');
    await expectNoAxeViolations(landing.container);
    landing.unmount();

    const browse = render(
      <MemoryRouter initialEntries={['/browse']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );
    await screen.findByRole('heading', { level: 2, name: /blue umbrella/i });
    await expectNoAxeViolations(browse.container);
  });

  it('passes axe-core checks on AuthPage and ClaimModal with keyboard focus trap', async () => {
    const authRender = render(
      <MemoryRouter initialEntries={['/register']}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    );
    await screen.findByRole('heading', { name: /create your account/i });
    await expectNoAxeViolations(authRender.container);
    authRender.unmount();

    const onClose = vi.fn();
    const modalRender = render(
      <ClaimModal
        foundItem={{
          id: 'f-1',
          type: 'found',
          reporterId: 'u2',
          reporterName: 'Finder',
          itemName: 'Silver Watch',
          category: 'Jewelry & Watches',
          description: 'Silver wristwatch found near fountain.',
          eventDateTime: '2026-12-09T10:00:00.000Z',
          location: { areaLabel: 'Plaza', locationRedacted: true },
          contactPreference: 'in_app_only',
          isSensitiveOrValuable: true,
          aiAnalysisStatus: 'skipped',
          status: 'active',
          createdAt: '2026-12-09T10:05:00.000Z',
          updatedAt: '2026-12-09T10:05:00.000Z',
        }}
        onClose={onClose}
        onSubmitted={vi.fn()}
      />
    );

    const closeBtn = screen.getByRole('button', {
      name: /close verification dialog/i,
    });
    await waitFor(() => expect(closeBtn).toHaveFocus());

    // Shift+Tab from first focusable element wraps to last focusable element inside modal
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    const submitBtn = screen.getByRole('button', {
      name: /submit verification claim/i,
    });
    expect(submitBtn).toHaveFocus();

    // Tab from last focusable element wraps back to first focusable element
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(closeBtn).toHaveFocus();

    await expectNoAxeViolations(modalRender.container);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('passes axe-core checks on AdminClaimsTab controls', async () => {
    const { container } = render(
      <AdminClaimsTab
        claims={[
          {
            claim: {
              id: 'claim-12345678',
              foundItemId: 'f-1',
              claimantId: 'c-1',
              claimantName: 'Alex Owner',
              claimantEmail: 'alex@example.com',
              status: 'pending',
              privateVerificationDetails: 'Engraved initials A.O.',
              createdAt: '2026-12-09T11:00:00.000Z',
              updatedAt: '2026-12-09T11:00:00.000Z',
            },
            foundItem: null,
            lostItem: null,
            foundItemPrivateCharacteristics: 'Initials A.O. on clasp',
          },
        ]}
        claimStatusFilter="pending"
        onFilterChange={vi.fn()}
        onReviewClaim={vi.fn()}
        busyId={null}
      />
    );

    await expectNoAxeViolations(container);
  });

  it('passes axe-core checks on ReportItemPage (Lost & Found), MatchesPage, DashboardPage, and NotificationsPage', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () =>
          JSON.stringify({
            items: [],
            matches: [],
            claims: [],
            notifications: [],
            unreadCount: 0,
            pagination: { page: 1, limit: 12, total: 0, totalPages: 1, hasMore: false },
          }),
      })
    );

    const lostForm = render(
      <MemoryRouter>
        <AuthProvider>
          <ReportItemPage type="lost" />
        </AuthProvider>
      </MemoryRouter>
    );
    await screen.findByRole('heading', { name: /report a lost item/i });
    await expectNoAxeViolations(lostForm.container);
    lostForm.unmount();

    const foundForm = render(
      <MemoryRouter>
        <AuthProvider>
          <ReportItemPage type="found" />
        </AuthProvider>
      </MemoryRouter>
    );
    await screen.findByRole('heading', { name: /report a found item/i });
    await expectNoAxeViolations(foundForm.container);
    foundForm.unmount();

    const matchesView = render(
      <MemoryRouter>
        <AuthProvider>
          <MatchesPage />
        </AuthProvider>
      </MemoryRouter>
    );
    await screen.findByRole('heading', { name: /potential match results/i });
    await expectNoAxeViolations(matchesView.container);
    matchesView.unmount();

    const dashboardView = render(
      <MemoryRouter>
        <AuthProvider>
          <DashboardPage />
        </AuthProvider>
      </MemoryRouter>
    );
    await screen.findByRole('heading', { name: /welcome,/i });
    await expectNoAxeViolations(dashboardView.container);
    dashboardView.unmount();

    const notificationsView = render(
      <MemoryRouter>
        <AuthProvider>
          <NotificationsPage />
        </AuthProvider>
      </MemoryRouter>
    );
    await screen.findByRole('heading', { name: /notifications/i });
    await expectNoAxeViolations(notificationsView.container);
  });
});
