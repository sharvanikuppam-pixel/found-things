import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive,
  CheckCircle2,
  ClipboardCheck,
  PlusCircle,
  Sparkles,
} from 'lucide-react';
import type {
  EnrichedMatchView,
  PublicItemReport,
  SanitizedClaimView,
} from '@lost-found/shared';
import { ItemTypeBadge, StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';

export function DashboardPage() {
  const { profile } = useAuth();
  const [myItems, setMyItems] = useState<PublicItemReport[]>([]);
  const [myMatches, setMyMatches] = useState<EnrichedMatchView[]>([]);
  const [myClaims, setMyClaims] = useState<SanitizedClaimView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [itemsRes, matchesRes, claimsRes] = await Promise.all([
        api.listItems({ mine: true }),
        api.listMatches(),
        api.listMyClaims(),
      ]);
      setMyItems(itemsRes.items);
      setMyMatches(matchesRes.matches);
      setMyClaims(claimsRes.claims);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to load dashboard data.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleArchiveItem = async (id: string) => {
    try {
      await api.updateItemStatus(id, 'archived');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update item.');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-brand-blue">
            Personal Workspace
          </p>
          <h1 className="mt-1 text-3xl font-extrabold text-navy-900">
            Welcome, {profile?.displayName || 'Detective'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track your lost and found reports, review AI match candidates, and follow
            ownership verification status.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            to="/report/lost"
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-blue px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-600"
          >
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            Report Lost
          </Link>
          <Link
            to="/report/found"
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-800"
          >
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            Report Found
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      {/* KPI Summary */}
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
            My Active Reports
          </p>
          <p className="mt-2 text-3xl font-extrabold text-navy-900">
            {myItems.filter((i) => i.status !== 'archived').length}
          </p>
        </div>
        <Link
          to="/matches"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card transition hover:border-brand-cyan"
        >
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-brand-blue">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Potential Matches
          </p>
          <p className="mt-2 text-3xl font-extrabold text-navy-900">
            {myMatches.length}
          </p>
        </Link>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600">
            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Verification Claims
          </p>
          <p className="mt-2 text-3xl font-extrabold text-navy-900">
            {myClaims.length}
          </p>
        </div>
      </div>

      {loading ? (
        <div
          className="mt-8 space-y-4"
          role="status"
          aria-label="Loading personal workspace"
        >
          {[1, 2].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-2xl bg-slate-200" />
          ))}
        </div>
      ) : (
        <div className="mt-10 grid gap-8 lg:grid-cols-12">
          {/* My Reports */}
          <section className="lg:col-span-7" aria-labelledby="my-reports-heading">
            <h2
              id="my-reports-heading"
              className="text-lg font-bold text-navy-900"
            >
              My Item Reports
            </h2>
            {myItems.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
                You haven&apos;t submitted any reports yet.
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {myItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-card"
                  >
                    <div className="flex items-center gap-4">
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.itemName}
                          className="h-16 w-16 rounded-xl object-cover"
                        />
                      ) : (
                        <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-navy-900 text-xs font-bold text-cyan-300">
                          {item.type.toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <ItemTypeBadge type={item.type} />
                          <StatusBadge status={item.status} />
                        </div>
                        <h3 className="mt-1 font-bold text-navy-900">{item.itemName}</h3>
                        <p className="text-xs text-slate-600">
                          {item.category} &bull; {item.location.areaLabel}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Link
                        to="/matches"
                        className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-brand-blue hover:bg-blue-100"
                      >
                        Matches
                      </Link>
                      {item.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => void handleArchiveItem(item.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                          Archive
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* My Ownership Claims */}
          <section className="lg:col-span-5" aria-labelledby="my-claims-heading">
            <h2 id="my-claims-heading" className="text-lg font-bold text-navy-900">
              My Ownership Claims
            </h2>
            {myClaims.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
                No ownership verification requests submitted yet.
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {myClaims.map((claim) => (
                  <div
                    key={claim.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge status={claim.status} />
                      <span className="text-[11px] text-slate-600">
                        {new Date(claim.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    {claim.foundItemSummary && (
                      <div className="mt-2.5">
                        <h3 className="text-sm font-bold text-navy-900">
                          {claim.foundItemSummary.itemName}
                        </h3>
                        <p className="text-xs text-slate-600">
                          {claim.foundItemSummary.category} &bull;{' '}
                          {claim.foundItemSummary.areaLabel}
                        </p>
                      </div>
                    )}
                    <p className="mt-2.5 text-xs font-semibold text-slate-700">
                      Private details submitted:
                    </p>
                    <p className="mt-1 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700">
                      {claim.privateVerificationDetails}
                    </p>
                    {claim.status === 'approved' && (
                      <p className="mt-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs font-medium text-emerald-900">
                        Approved for handover. Follow administrator instructions to collect
                        your item so the case can be marked recovered.
                      </p>
                    )}
                    {claim.reviewNotes && (
                      <div className="mt-3 flex items-start gap-2 rounded-lg border border-blue-100 bg-blue-50/70 p-2.5 text-xs text-navy-900">
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-blue"
                          aria-hidden="true"
                        />
                        <div>
                          <span className="font-semibold">Admin Review: </span>
                          {claim.reviewNotes}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
