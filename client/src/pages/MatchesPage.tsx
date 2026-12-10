import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  Check,
  MapPin,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_MATCHING_WEIGHTS,
  type EnrichedMatchView,
  type MatchingWeights,
} from '@lost-found/shared';
import { ClaimModal } from '../components/ClaimModal';
import { ConfidenceBadge, StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';

const DIMENSION_LABELS: Array<{
  key: keyof EnrichedMatchView['match']['dimensionScores'];
  label: string;
}> = [
  { key: 'category', label: 'Category' },
  { key: 'descriptionSimilarity', label: 'Description' },
  { key: 'imageCharacteristics', label: 'Visual / AI' },
  { key: 'color', label: 'Color' },
  { key: 'brand', label: 'Brand' },
  { key: 'locationProximity', label: 'Location' },
  { key: 'timeDifference', label: 'Timeline' },
];

export function MatchesPage() {
  const { firebaseUser } = useAuth();
  const [matches, setMatches] = useState<EnrichedMatchView[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshingItemId, setRefreshingItemId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeClaim, setActiveClaim] = useState<EnrichedMatchView | null>(null);
  const [showWeights, setShowWeights] = useState(false);
  const [weights, setWeights] = useState<MatchingWeights>({
    ...DEFAULT_MATCHING_WEIGHTS,
  });

  const loadMatches = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listMatches();
      setMatches(res.matches);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to load potential matches.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMatches();
  }, [loadMatches]);

  const handleReEvaluate = async (itemId: string) => {
    setRefreshingItemId(itemId);
    try {
      await api.evaluateMatches(itemId, weights);
      await loadMatches();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Re-evaluation failed.');
    } finally {
      setRefreshingItemId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-brand-blue">
            Intelligent Matching Engine
          </p>
          <h1 className="mt-1 text-3xl font-extrabold text-navy-900">
            Potential Match Results
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Explainable weighted scores across 7 signals. A high score indicates similarity
            only—never confirmed ownership.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowWeights((prev) => !prev)}
            aria-expanded={showWeights}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            {showWeights ? 'Hide Weight Tuner' : 'Customize Weights'}
          </button>
          <button
            type="button"
            onClick={() => void loadMatches()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh Matches
          </button>
        </div>
      </div>

      {showWeights && (
        <section
          aria-label="Matching Engine Weight Configuration"
          className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-card"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-navy-900">
                Configurable Matching Weights (Auto-Normalized 0–100)
              </h2>
              <p className="text-xs text-slate-600">
                Adjust signal importance, then click &ldquo;Re-score&rdquo; on any match
                card below.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setWeights({ ...DEFAULT_MATCHING_WEIGHTS })}
              className="text-xs font-semibold text-brand-blue hover:underline"
            >
              Reset Defaults
            </button>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {DIMENSION_LABELS.map(({ key, label }) => (
              <div key={key}>
                <div className="flex justify-between text-xs font-semibold text-navy-900">
                  <label htmlFor={`weight-${key}`}>{label}</label>
                  <span>{Math.round(weights[key] * 100)}%</span>
                </div>
                <input
                  id={`weight-${key}`}
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={weights[key]}
                  onChange={(e) =>
                    setWeights((prev) => ({
                      ...prev,
                      [key]: Number.parseFloat(e.target.value),
                    }))
                  }
                  className="mt-1.5 w-full accent-brand-blue"
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {error && (
        <div
          role="alert"
          className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div
          className="mt-8 space-y-4"
          role="status"
          aria-label="Loading potential matches"
        >
          {[1, 2].map((i) => (
            <div key={i} className="h-64 animate-pulse rounded-2xl bg-slate-200" />
          ))}
        </div>
      ) : matches.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Sparkles className="mx-auto h-10 w-10 text-brand-cyan" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-bold text-navy-900">
            No potential matches detected yet
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            Once someone submits a matching lost or found report, our engine will
            automatically score it and alert you.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              to="/report/lost"
              className="rounded-xl bg-brand-blue px-4 py-2.5 text-sm font-semibold text-white"
            >
              Report Lost Item
            </Link>
            <Link
              to="/browse"
              className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-navy-900"
            >
              Browse All Reports
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-8 space-y-6">
          {matches.map((entry) => {
            const { match, lostItem, foundItem } = entry;
            const isLostOwner = firebaseUser?.uid === lostItem.reporterId;
            const myItemId = isLostOwner ? lostItem.id : foundItem.id;
            const canRequestVerification =
              firebaseUser?.uid !== foundItem.reporterId &&
              foundItem.status !== 'recovered' &&
              foundItem.status !== 'archived' &&
              match.status !== 'claim_pending' &&
              match.status !== 'approved' &&
              match.status !== 'recovered';

            return (
              <article
                key={match.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card"
              >
                {/* Header Bar */}
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-navy-900 px-6 py-4 text-white">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center rounded-xl bg-brand-cyan px-3 py-1 text-base font-extrabold text-navy-950">
                      {match.score}% Match
                    </span>
                    <ConfidenceBadge level={match.confidenceLevel} />
                    <StatusBadge status={foundItem.status} />
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleReEvaluate(myItemId)}
                      disabled={refreshingItemId === myItemId}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-navy-700 bg-navy-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-navy-700 disabled:opacity-60"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Re-score
                    </button>
                    {canRequestVerification ? (
                      <button
                        type="button"
                        onClick={() => setActiveClaim(entry)}
                        className="rounded-lg bg-brand-blue px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                      >
                        Request Ownership Verification
                      </button>
                    ) : match.status === 'claim_pending' ? (
                      <span className="rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200">
                        Verification Pending
                      </span>
                    ) : match.status === 'approved' ? (
                      <span className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200">
                        Ownership Approved
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="p-6">
                  {/* Side-by-side Lost vs Found */}
                  <div className="grid gap-6 md:grid-cols-2">
                    {[
                      { label: 'Lost Report', item: lostItem },
                      { label: 'Found Report', item: foundItem },
                    ].map(({ label, item }) => (
                      <div
                        key={item.id}
                        className="flex gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                      >
                        <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-slate-200">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={`${item.itemName}`}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[11px] font-medium text-slate-500">
                              No photo
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-brand-blue">
                            {label} &bull; {item.category}
                          </span>
                          <h2 className="truncate text-base font-bold text-navy-900">
                            {item.itemName}
                          </h2>
                          <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                            {item.description}
                          </p>
                          <div className="mt-2 space-y-1 text-[11px] text-slate-600">
                            <p className="flex items-center gap-1">
                              <MapPin className="h-3 w-3" aria-hidden="true" />
                              {item.location.areaLabel}
                              {item.location.locationRedacted && ' (Exact spot hidden)'}
                            </p>
                            <p className="flex items-center gap-1">
                              <Calendar className="h-3 w-3" aria-hidden="true" />
                              {new Date(item.eventDateTime).toLocaleDateString()}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Explanation & Disclaimer */}
                  <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50/60 p-4">
                    <p className="text-sm font-medium text-navy-900">
                      {match.explanation}
                    </p>
                    <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-amber-800">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {match.disclaimer}
                    </p>
                  </div>

                  {/* 7-Dimension Breakdown */}
                  <div className="mt-5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      Weighted Dimension Breakdown
                    </h3>
                    <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                      {DIMENSION_LABELS.map(({ key, label }) => {
                        const pct = Math.round(match.dimensionScores[key] * 100);
                        return (
                          <div
                            key={key}
                            className="rounded-xl border border-slate-200 bg-white p-2.5 text-center"
                          >
                            <p className="text-[11px] font-medium text-slate-600">
                              {label}
                            </p>
                            <p className="mt-0.5 text-sm font-bold text-navy-900">
                              {pct}%
                            </p>
                            <div
                              role="progressbar"
                              aria-valuenow={pct}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-label={`${label} similarity score`}
                              className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
                            >
                              <div
                                className="h-full rounded-full bg-brand-blue"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Similarities & Differences */}
                  <div className="mt-5 grid gap-4 md:grid-cols-2">
                    <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-4">
                      <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-900">
                        <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                        Matching Characteristics
                      </h3>
                      {match.matchingCharacteristics.length > 0 ? (
                        <ul className="mt-2 space-y-1 text-xs text-emerald-950">
                          {match.matchingCharacteristics.map((c, idx) => (
                            <li key={idx}>&bull; {c}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-xs text-slate-500">
                          No strong matching traits detected.
                        </p>
                      )}
                    </div>

                    <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-4">
                      <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-900">
                        <AlertTriangle
                          className="h-4 w-4 text-amber-600"
                          aria-hidden="true"
                        />
                        Differences &amp; Uncertainties
                      </h3>
                      {match.differences.length > 0 ? (
                        <ul className="mt-2 space-y-1 text-xs text-amber-950">
                          {match.differences.map((d, idx) => (
                            <li key={idx} className="flex items-start gap-1.5">
                              <XCircle
                                className="mt-0.5 h-3 w-3 shrink-0 text-amber-600"
                                aria-hidden="true"
                              />
                              <span>{d}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-xs text-emerald-800">
                          No major discrepancies flagged.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {activeClaim && (
        <ClaimModal
          foundItem={activeClaim.foundItem}
          lostItemId={
            firebaseUser?.uid === activeClaim.lostItem.reporterId
              ? activeClaim.lostItem.id
              : undefined
          }
          matchId={activeClaim.match.id}
          onClose={() => setActiveClaim(null)}
          onSubmitted={() => void loadMatches()}
        />
      )}
    </div>
  );
}
