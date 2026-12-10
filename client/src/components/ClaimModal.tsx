import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, Lock, X } from 'lucide-react';
import type { PublicItemReport } from '@lost-found/shared';
import { api, ApiError } from '../lib/api';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]):not([tabindex="-1"]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ClaimModal({
  foundItem,
  lostItemId,
  matchId,
  onClose,
  onSubmitted,
}: {
  foundItem: PublicItemReport;
  lostItemId?: string;
  matchId?: string;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const [privateDetails, setPrivateDetails] = useState('');
  const [proofNotes, setProofNotes] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !panelRef.current) return;

      const focusables = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      );
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === first || !panelRef.current.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !panelRef.current.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus?.();
    };
  }, [onClose]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await api.submitClaim({
        foundItemId: foundItem.id,
        lostItemId,
        matchId,
        privateVerificationDetails: privateDetails,
        ownershipProofNotes: proofNotes || undefined,
        contactMessage: contactMessage || undefined,
      });
      setSuccess(true);
      onSubmitted();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not submit your verification claim. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="claim-modal-title"
      aria-describedby="claim-modal-privacy-note"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close ownership verification dialog backdrop"
        onClick={onClose}
        className="fixed inset-0 bg-navy-950/70 backdrop-blur-sm"
      />
      <div
        ref={panelRef}
        className="relative z-10 animate-fade-in w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-elevated"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-blue">
              Ownership Verification
            </p>
            <h2 id="claim-modal-title" className="mt-1 text-xl font-bold text-navy-900">
              Verify Ownership: {foundItem.itemName}
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 hover:text-navy-900"
            aria-label="Close verification dialog"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div
          id="claim-modal-privacy-note"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-blue-100 bg-blue-50/70 p-3.5 text-xs text-navy-900"
        >
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-brand-blue" aria-hidden="true" />
          <p>
            Your private identifying details are protected and visible{' '}
            <strong>only to platform administrators</strong> reviewing your claim—never to
            the public or unverified users.
          </p>
        </div>

        {success ? (
          <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center">
            <CheckCircle2
              className="mx-auto h-10 w-10 text-emerald-700"
              aria-hidden="true"
            />
            <h3 className="mt-3 text-base font-bold text-emerald-950">
              Verification Request Submitted
            </h3>
            <p className="mt-1 text-sm text-emerald-900">
              An administrator will review your private details against the finder&apos;s
              report and notify you once a decision is made.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-4 rounded-xl bg-navy-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-navy-800"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
              >
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="private-details"
                className="block text-sm font-semibold text-navy-900"
              >
                Private Identifying Details <span className="text-rose-700">*</span>
              </label>
              <p className="mt-0.5 text-xs text-slate-600">
                Provide details not visible in public photos: serial/IMEI last 4 digits,
                contents inside, lock screen wallpaper, engravings, or hidden marks.
              </p>
              <textarea
                id="private-details"
                required
                minLength={10}
                maxLength={2000}
                rows={4}
                value={privateDetails}
                onChange={(e) => setPrivateDetails(e.target.value)}
                placeholder="Example: Serial ends in 482A, blue scratch inside battery cover, sticker with initials..."
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-navy-900 placeholder:text-slate-500 focus:border-brand-blue"
              />
            </div>

            <div>
              <label
                htmlFor="proof-notes"
                className="block text-sm font-semibold text-navy-900"
              >
                Proof of Ownership Notes (Optional)
              </label>
              <input
                id="proof-notes"
                type="text"
                maxLength={1000}
                value={proofNotes}
                onChange={(e) => setProofNotes(e.target.value)}
                placeholder="Receipt date, purchase store, warranty ID..."
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-navy-900 placeholder:text-slate-500 focus:border-brand-blue"
              />
            </div>

            <div>
              <label
                htmlFor="contact-msg"
                className="block text-sm font-semibold text-navy-900"
              >
                Handover Availability Note (Optional)
              </label>
              <input
                id="contact-msg"
                type="text"
                maxLength={500}
                value={contactMessage}
                onChange={(e) => setContactMessage(e.target.value)}
                placeholder="Preferred safe pickup window..."
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-navy-900 placeholder:text-slate-500 focus:border-brand-blue"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-brand-blue px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-600 disabled:opacity-60"
              >
                {submitting ? 'Submitting...' : 'Submit Verification Claim'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
