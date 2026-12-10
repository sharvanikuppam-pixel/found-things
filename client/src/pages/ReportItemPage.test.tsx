import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicItemReport } from '@lost-found/shared';
import { ApiError, api } from '../lib/api';
import { ReportItemPage } from './ReportItemPage';

const refreshUnreadMock = vi.fn().mockResolvedValue(undefined);

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    refreshUnreadCount: refreshUnreadMock,
  }),
}));

describe('ReportItemPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    refreshUnreadMock.mockClear();
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:mock-preview'),
      revokeObjectURL: vi.fn(),
    });
  });

  it('validates image type/size, previews AI analysis, applies suggested category, and submits report', async () => {
    const analyzeSpy = vi.spyOn(api, 'analyzeImage').mockResolvedValue({
      status: 'completed',
      analysis: {
        probableCategory: 'Wallet & Cards',
        objectLabel: 'Bifold Wallet',
        colors: ['black'],
        shape: 'rectangular',
        brand: 'Fossil',
        distinctiveFeatures: ['pebbled leather'],
        condition: 'good',
        confidence: 'high',
        uncertaintyNotes: 'Interior not shown.',
        structuredSummary: 'Black Fossil leather wallet.',
        analyzedAt: '2026-06-01T10:00:00.000Z',
        model: 'gemini-3.5-flash-lite',
        disclaimer: 'AI does not prove ownership.',
      },
    });

    const createdItem: PublicItemReport = {
      id: 'item-created-1',
      type: 'lost',
      reporterId: 'u1',
      reporterName: 'Sam',
      itemName: 'Fossil Wallet',
      category: 'Wallet & Cards',
      description: 'Lost black leather wallet near central courtyard benches.',
      eventDateTime: '2026-06-01T10:00:00.000Z',
      location: { areaLabel: 'Central Courtyard' },
      contactPreference: 'email',
      isSensitiveOrValuable: true,
      aiAnalysisStatus: 'completed',
      status: 'active',
      createdAt: '2026-06-01T10:05:00.000Z',
      updatedAt: '2026-06-01T10:05:00.000Z',
    };

    const createSpy = vi.spyOn(api, 'createItem').mockResolvedValue({
      item: createdItem,
      matchesCreated: [],
      workflowTrace: [
        {
          agent: 'ImageAnalysisAgent',
          status: 'completed',
          summary: 'Extracted Fossil wallet.',
        },
      ],
    });

    const { container } = render(
      <MemoryRouter>
        <ReportItemPage type="lost" />
      </MemoryRouter>
    );

    const fileInput = container.querySelector('#item-image') as HTMLInputElement;

    // Invalid MIME type rejected cleanly
    const badFile = new File(['hello'], 'doc.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Please select a JPEG, PNG, or WebP image.'
    );

    // Oversized (> 5MB) rejected cleanly
    const bigFile = new File(['x'], 'huge.png', { type: 'image/png' });
    Object.defineProperty(bigFile, 'size', { value: 6 * 1024 * 1024 });
    fireEvent.change(fileInput, { target: { files: [bigFile] } });
    expect(screen.getByRole('alert')).toHaveTextContent('Image must be 5 MB or smaller.');

    // Valid PNG triggers preview and Gemini AI preview button
    const validFile = new File(['pngbytes'], 'wallet.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    fireEvent.click(screen.getByRole('button', { name: /Preview AI Analysis/i }));
    await waitFor(() => {
      expect(analyzeSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Black Fossil leather wallet.')).toBeInTheDocument();
    });

    // Apply AI suggested category button
    fireEvent.click(screen.getByRole('button', { name: /Use Category: Wallet & Cards/i }));

    // Fill required form fields including email contact preference
    fireEvent.change(screen.getByLabelText(/Item Name/i), {
      target: { value: 'Fossil Wallet' },
    });
    fireEvent.change(screen.getByLabelText(/Description/i), {
      target: { value: 'Lost black leather wallet near central courtyard benches.' },
    });
    fireEvent.change(screen.getByLabelText(/Approximate Area/i), {
      target: { value: 'Central Courtyard' },
    });
    fireEvent.change(screen.getByLabelText(/Additional Identifying Characteristics/i), {
      target: { value: 'Brass key inside coin pouch.' },
    });
    fireEvent.change(screen.getByLabelText(/Contact Preference/i), {
      target: { value: 'email' },
    });
    fireEvent.change(screen.getByLabelText(/Contact Email/i), {
      target: { value: 'owner@example.com' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Submit Lost Item Report/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(refreshUnreadMock).toHaveBeenCalledTimes(1);
      expect(
        screen.getByRole('heading', { name: 'Lost Item Report Published' })
      ).toBeInTheDocument();
    });
  });

  it('surfaces backend validation errors cleanly when submission is rejected', async () => {
    vi.spyOn(api, 'createItem').mockRejectedValueOnce(
      new ApiError(
        400,
        'VALIDATION_ERROR',
        'Contact value is required when email or phone preference is selected.'
      )
    );

    const { container } = render(
      <MemoryRouter>
        <ReportItemPage type="found" />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Item Name/i), {
      target: { value: 'AirPods Case' },
    });
    fireEvent.change(screen.getByLabelText(/Description/i), {
      target: { value: 'Found white charging case near gym locker room.' },
    });
    fireEvent.change(screen.getByLabelText(/Approximate Area/i), {
      target: { value: 'Recreation Center' },
    });
    fireEvent.change(screen.getByLabelText(/Additional Identifying Characteristics/i), {
      target: { value: 'Scuff near hinge.' },
    });
    fireEvent.change(screen.getByLabelText(/Contact Preference/i), {
      target: { value: 'phone' },
    });

    const form = container.querySelector('form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Contact value is required when email or phone preference is selected.'
      );
    });
  });
});
