import { useState } from 'react';
import { CheckCircle2, Lock, XCircle } from 'lucide-react';
import type {
  ClaimStatus,
  PublicItemReport,
  SanitizedClaimView,
} from '@lost-found/shared';
import { StatusBadge } from '../StatusBadge';

export interface AdminClaimRow {
  claim: SanitizedClaimView;
  foundItem: PublicItemReport | null;
  lostItem: PublicItemReport | null;
  foundItemPrivateCharacteristics: string | null;
}

export function AdminClaimsTab({
  claims,
  claimStatusFilter,
  onFilterChange,
  onReviewClaim,
  busyId,
}: {
  claims: AdminClaimRow[];
  claimStatusFilter: ClaimStatus | '';
  onFilterChange: (status: ClaimStatus | '') => void;
  onReviewClaim: (
    claimId: string,
    decision: 'approved' | 'rejected' | 'recovered',
    notes: string
  ) => void;
  busyId: string | null;
}) {
  const [reviewNotesMap, setReviewNotesMap] = useState<Record<string, string>>({});

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-navy-900">
          Ownership Verification Queue
        </h2>
        <select
          value={claimStatusFilter}
          onChange={(e) => onFilterChange(e.target.value as ClaimStatus | '')}
          aria-label="Filter claims by status"
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900"
        >
          <option value="">All Claims</option>
          <option value="pending">Pending Review</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="recovered">Recovered</option>
        </select>
      </div>

      {claims.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
          No claims match the selected filter.
        </div>
      ) : (
        claims.map(
          ({ claim, foundItem, lostItem, foundItemPrivateCharacteristics }) => (
            <article
              key={claim.id}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={claim.status} />
                    <span className="text-sm font-bold text-navy-900">
                      Claimant: {claim.claimantName} ({claim.claimantEmail})
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Submitted {new Date(claim.createdAt).toLocaleString()}
                  </p>
                </div>
                <span className="font-mono text-xs text-slate-600">
                  #{claim.id.slice(0, 8)}
                </span>
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-brand-blue">
                    Found Item Reference
                  </p>
                  <p className="mt-1 font-bold text-navy-900">
                    {foundItem?.itemName || claim.foundItemId}
                  </p>
                  {foundItem && (
                    <p className="mt-1 text-xs text-slate-600">{foundItem.description}</p>
                  )}
                  <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5">
                    <p className="text-[11px] font-bold text-amber-900">
                      Finder&apos;s Hidden Identifying Traits:
                    </p>
                    <p className="mt-0.5 text-xs text-amber-950">
                      {foundItemPrivateCharacteristics || 'Not provided'}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-cyan-200 bg-cyan-50/40 p-4">
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-navy-900">
                    <Lock className="h-3.5 w-3.5 text-brand-blue" aria-hidden="true" />
                    Claimant Private Verification Answer
                  </p>
                  <p className="mt-2 text-sm font-medium text-navy-900">
                    {claim.privateVerificationDetails}
                  </p>
                  {claim.ownershipProofNotes && (
                    <p className="mt-2 text-xs text-slate-700">
                      <strong>Proof Notes:</strong> {claim.ownershipProofNotes}
                    </p>
                  )}
                  {lostItem && (
                    <p className="mt-2 text-xs text-slate-700">
                      <strong>Linked Lost Report:</strong> {lostItem.itemName}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label
                    htmlFor={`review-note-${claim.id}`}
                    className="block text-xs font-semibold text-navy-900"
                  >
                    Administrator Review Notes
                  </label>
                  <input
                    id={`review-note-${claim.id}`}
                    type="text"
                    value={reviewNotesMap[claim.id] ?? claim.reviewNotes ?? ''}
                    onChange={(e) =>
                      setReviewNotesMap((prev) => ({
                        ...prev,
                        [claim.id]: e.target.value,
                      }))
                    }
                    placeholder="Document verification check outcome..."
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-navy-900"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyId === claim.id}
                    onClick={() =>
                      onReviewClaim(
                        claim.id,
                        'approved',
                        reviewNotesMap[claim.id] ?? ''
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === claim.id}
                    onClick={() =>
                      onReviewClaim(
                        claim.id,
                        'rejected',
                        reviewNotesMap[claim.id] ?? ''
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-xl bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-60"
                  >
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={busyId === claim.id}
                    onClick={() =>
                      onReviewClaim(
                        claim.id,
                        'recovered',
                        reviewNotesMap[claim.id] ?? ''
                      )
                    }
                    className="rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-cyan-300 hover:bg-navy-800 disabled:opacity-60"
                  >
                    Mark Recovered
                  </button>
                </div>
              </div>
            </article>
          )
        )
      )}
    </div>
  );
}
