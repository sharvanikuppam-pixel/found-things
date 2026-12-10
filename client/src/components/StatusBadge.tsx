import {
  Archive,
  CheckCircle2,
  Clock,
  HelpCircle,
  Search,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { ClaimStatus, ConfidenceLevel, ItemStatus, ItemType } from '@lost-found/shared';

export function ItemTypeBadge({ type }: { type: ItemType }) {
  const styles =
    type === 'lost'
      ? 'bg-amber-50 text-amber-900 border-amber-200'
      : 'bg-cyan-50 text-cyan-900 border-cyan-200';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${styles}`}
    >
      {type === 'lost' ? (
        <Search className="h-3 w-3" aria-hidden="true" />
      ) : (
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
      )}
      {type}
    </span>
  );
}

export function StatusBadge({ status }: { status: ItemStatus | ClaimStatus }) {
  const map: Record<string, { classes: string; Icon: typeof Clock }> = {
    active: { classes: 'bg-blue-50 text-blue-900 border-blue-200', Icon: Search },
    under_review: { classes: 'bg-amber-50 text-amber-900 border-amber-200', Icon: Clock },
    pending: { classes: 'bg-amber-50 text-amber-900 border-amber-200', Icon: Clock },
    matched: { classes: 'bg-cyan-50 text-cyan-900 border-cyan-200', Icon: Sparkles },
    approved: {
      classes: 'bg-emerald-50 text-emerald-900 border-emerald-200',
      Icon: CheckCircle2,
    },
    recovered: {
      classes: 'bg-emerald-100 text-emerald-950 border-emerald-300',
      Icon: CheckCircle2,
    },
    rejected: { classes: 'bg-rose-50 text-rose-900 border-rose-200', Icon: XCircle },
    archived: { classes: 'bg-slate-100 text-slate-800 border-slate-200', Icon: Archive },
  };

  const entry = map[status] ?? {
    classes: 'bg-slate-100 text-slate-800 border-slate-200',
    Icon: HelpCircle,
  };
  const Icon = entry.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${entry.classes}`}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {status.replace('_', ' ')}
    </span>
  );
}

export function ConfidenceBadge({ level }: { level: ConfidenceLevel }) {
  const styles: Record<ConfidenceLevel, string> = {
    high: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    medium: 'bg-blue-50 text-blue-900 border-blue-200',
    low: 'bg-slate-100 text-slate-800 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${styles[level]}`}
    >
      {level} confidence
    </span>
  );
}
