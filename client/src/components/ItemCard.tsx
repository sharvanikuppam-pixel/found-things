import { memo } from 'react';
import { Calendar, Lock, MapPin, Package, ShieldAlert, Sparkles } from 'lucide-react';
import type { PublicItemReport } from '@lost-found/shared';
import { ItemTypeBadge, StatusBadge } from './StatusBadge';

export const ItemCard = memo(function ItemCard({
  item,
  onRequestVerification,
  currentUserId,
  headingLevel = 'h3',
}: {
  item: PublicItemReport;
  onRequestVerification?: (item: PublicItemReport) => void;
  currentUserId?: string;
  headingLevel?: 'h2' | 'h3';
}) {
  const isOwner = currentUserId === item.reporterId;
  const canClaim =
    item.type === 'found' &&
    !isOwner &&
    item.status !== 'recovered' &&
    item.status !== 'archived' &&
    Boolean(onRequestVerification);

  const HeadingTag = headingLevel;

  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card transition-shadow hover:shadow-elevated">
      <div className="relative h-44 w-full bg-slate-100">
        {item.imageUrl ? (
          <img
            src={item.imageUrl}
            alt={`${item.itemName} (${item.category})`}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-navy-900 to-navy-800 text-slate-200">
            <Package className="h-10 w-10 text-cyan-300" aria-hidden="true" />
            <span className="mt-2 text-xs font-medium">No photo uploaded</span>
          </div>
        )}
        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          <ItemTypeBadge type={item.type} />
          <StatusBadge status={item.status} />
        </div>
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-blue">
              {item.category}
            </p>
            <HeadingTag className="mt-0.5 text-lg font-bold text-navy-900">
              {item.itemName}
            </HeadingTag>
          </div>
          {item.isSensitiveOrValuable && (
            <span
              className="inline-flex items-center gap-1 rounded-md bg-navy-900/5 px-2 py-1 text-[11px] font-semibold text-navy-800"
              title="Sensitive or valuable item — exact spot protected"
            >
              <Lock className="h-3 w-3 text-brand-blue" aria-hidden="true" />
              Protected
            </span>
          )}
        </div>

        <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-700">
          {item.description}
        </p>

        {item.aiAnalysis && (
          <div className="mt-3 rounded-xl border border-cyan-200 bg-cyan-50/60 p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-navy-900">
              <Sparkles className="h-3.5 w-3.5 text-brand-blue" aria-hidden="true" />
              <span>AI Summary ({item.aiAnalysis.confidence} confidence)</span>
            </div>
            <p className="mt-1 text-xs text-slate-700">
              {item.aiAnalysis.structuredSummary}
            </p>
            {item.aiAnalysis.colors.length > 0 && (
              <p className="mt-1 text-[11px] text-slate-600">
                Colors: {item.aiAnalysis.colors.join(', ')}
                {item.aiAnalysis.brand ? ` • Brand: ${item.aiAnalysis.brand}` : ''}
              </p>
            )}
          </div>
        )}

        <dl className="mt-4 space-y-1.5 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
            <dt className="sr-only">Approximate Location</dt>
            <dd className="truncate">
              {item.location.areaLabel}
              {item.location.locationRedacted && (
                <span className="ml-1.5 text-[11px] font-semibold text-amber-800">
                  (Exact spot hidden)
                </span>
              )}
            </dd>
          </div>
          <div className="flex items-center gap-2">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
            <dt className="sr-only">Reported Event Date</dt>
            <dd>{new Date(item.eventDateTime).toLocaleString()}</dd>
          </div>
        </dl>

        {item.type === 'found' && (
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-600">
            <ShieldAlert className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>Private verification required before owner handover</span>
          </div>
        )}

        <div className="mt-auto pt-4">
          {canClaim ? (
            <button
              type="button"
              onClick={() => onRequestVerification?.(item)}
              className="w-full rounded-xl bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-800"
            >
              Request Ownership Verification
            </button>
          ) : isOwner ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-center text-xs font-medium text-slate-700">
              Reported by you
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
});
