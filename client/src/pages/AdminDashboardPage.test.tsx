import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '../lib/api';
import { AdminDashboardPage } from './AdminDashboardPage';

const sampleAnalytics = {
  totalReports: 6,
  lostItems: 4,
  foundItems: 2,
  potentialMatches: 3,
  recoveredItems: 1,
  pendingClaims: 1,
  approvedClaims: 1,
  rejectedClaims: 0,
  recoveryRatePercent: 17,
  categoryBreakdown: [
    { category: 'Electronics' as const, lost: 3, found: 1, recovered: 1 },
  ],
  statusBreakdown: {
    active: 3,
    under_review: 1,
    matched: 1,
    recovered: 1,
    archived: 0,
  },
};

const sampleItems = [
  {
    id: 'found-1',
    type: 'found' as const,
    reporterId: 'u2',
    reporterName: 'Finder',
    itemName: 'Silver MacBook Air',
    category: 'Electronics' as const,
    description: '13-inch laptop left in study pod.',
    identifyingCharacteristics: 'Blue sticker on bottom case',
    eventDateTime: '2026-06-01T10:00:00.000Z',
    location: { areaLabel: 'Engineering Hall', exactSpot: 'Pod 4' },
    contactPreference: 'in_app_only' as const,
    isSensitiveOrValuable: true,
    aiAnalysisStatus: 'completed' as const,
    status: 'under_review' as const,
    createdAt: '2026-06-01T10:05:00.000Z',
    updatedAt: '2026-06-01T10:05:00.000Z',
  },
];

const sampleClaims = [
  {
    claim: {
      id: 'claim-1001',
      foundItemId: 'found-1',
      lostItemId: 'lost-1',
      claimantId: 'u1',
      claimantName: 'Alex Claimant',
      claimantEmail: 'alex@example.com',
      privateVerificationDetails: 'Blue geometric sticker near hinge',
      ownershipProofNotes: 'Serial ends in 789X',
      status: 'pending' as const,
      createdAt: '2026-06-01T11:00:00.000Z',
      updatedAt: '2026-06-01T11:00:00.000Z',
    },
    foundItem: {
      id: 'found-1',
      type: 'found' as const,
      reporterId: 'u2',
      reporterName: 'Finder',
      itemName: 'Silver MacBook Air',
      category: 'Electronics' as const,
      description: '13-inch laptop left in study pod.',
      eventDateTime: '2026-06-01T10:00:00.000Z',
      location: { areaLabel: 'Engineering Hall', locationRedacted: true },
      contactPreference: 'in_app_only' as const,
      isSensitiveOrValuable: true,
      aiAnalysisStatus: 'completed' as const,
      status: 'under_review' as const,
      createdAt: '2026-06-01T10:05:00.000Z',
      updatedAt: '2026-06-01T10:05:00.000Z',
    },
    lostItem: null,
    foundItemPrivateCharacteristics: 'Blue sticker on bottom case',
  },
];

const sampleLogs = [
  {
    id: 'log-1',
    actorId: 'admin-1',
    actorEmail: 'admin@example.com',
    actorRole: 'user' as const,
    action: 'CLAIM_SUBMITTED',
    targetType: 'claim' as const,
    targetId: 'claim-1001',
    details: { note: 'Submitted verification details.' },
    createdAt: '2026-06-01T11:00:00.000Z',
  },
];

describe('AdminDashboardPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, 'getAdminAnalytics').mockResolvedValue({ analytics: sampleAnalytics });
    vi.spyOn(api, 'getAdminClaims').mockResolvedValue({ claims: sampleClaims });
    vi.spyOn(api, 'getAdminItems').mockResolvedValue({ items: sampleItems });
    vi.spyOn(api, 'getAuditLogs').mockResolvedValue({ logs: sampleLogs });
  });

  it('loads KPI metrics and claims, handles keyboard tab switching, and triggers claim review & item management', async () => {
    const reviewSpy = vi
      .spyOn(api, 'reviewClaim')
      .mockResolvedValue({ claim: sampleClaims[0].claim });
    const updateItemSpy = vi
      .spyOn(api, 'adminUpdateItem')
      .mockResolvedValue({ item: sampleItems[0] });
    const deleteItemSpy = vi
      .spyOn(api, 'adminDeleteItem')
      .mockResolvedValue({ success: true });

    render(<AdminDashboardPage />);

    await waitFor(() => {
      expect(screen.getByText('Silver MacBook Air')).toBeInTheDocument();
    });

    expect(screen.getByText('Total Reports')).toBeInTheDocument();
    expect(screen.getByText('Blue sticker on bottom case')).toBeInTheDocument();

    // Enter review notes and approve claim
    const noteInput = screen.getByLabelText('Administrator Review Notes');
    fireEvent.change(noteInput, { target: { value: 'Sticker confirmed.' } });
    fireEvent.click(screen.getByRole('button', { name: /Approve/i }));

    await waitFor(() => {
      expect(reviewSpy).toHaveBeenCalledWith(
        'claim-1001',
        'approved',
        'Sticker confirmed.'
      );
    });

    // Keyboard ArrowRight switches tab from Claim Review -> Report Management
    const claimsTab = screen.getByRole('tab', { name: /Claim Review/i });
    fireEvent.keyDown(claimsTab, { key: 'ArrowRight' });
    expect(
      screen.getByRole('tab', { name: /Report Management/i })
    ).toHaveAttribute('aria-selected', 'true');

    // Update status, toggle sensitivity, and delete report
    fireEvent.change(screen.getByLabelText('Status for Silver MacBook Air'), {
      target: { value: 'matched' },
    });
    await waitFor(() => {
      expect(updateItemSpy).toHaveBeenCalledWith('found-1', { status: 'matched' });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Sensitive' }));
    await waitFor(() => {
      expect(updateItemSpy).toHaveBeenCalledWith('found-1', {
        status: 'under_review',
        isSensitiveOrValuable: false,
      });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Delete report Silver MacBook Air' }));
    await waitFor(() => {
      expect(deleteItemSpy).toHaveBeenCalledWith('found-1');
    });

    // Switch through Analytics & Audit Logs tabs
    fireEvent.click(screen.getByRole('tab', { name: /Analytics/i }));
    expect(screen.getByText('Electronics')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Audit Logs/i }));
    expect(screen.getByText('CLAIM_SUBMITTED')).toBeInTheDocument();
  });

  it('displays an accessible error banner when loading admin console data or mutations fail', async () => {
    vi.spyOn(api, 'getAdminAnalytics').mockRejectedValueOnce(
      new ApiError(403, 'FORBIDDEN', 'Admin role required.')
    );

    render(<AdminDashboardPage />);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Admin role required.');
    });
  });
});
