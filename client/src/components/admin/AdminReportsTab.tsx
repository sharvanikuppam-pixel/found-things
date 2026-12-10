import { Trash2 } from 'lucide-react';
import type { ItemReport, ItemStatus } from '@lost-found/shared';
import { ItemTypeBadge } from '../StatusBadge';

export function AdminReportsTab({
  items,
  busyId,
  onStatusChange,
  onToggleSensitive,
  onDeleteItem,
}: {
  items: ItemReport[];
  busyId: string | null;
  onStatusChange: (id: string, status: ItemStatus) => void;
  onToggleSensitive: (item: ItemReport) => void;
  onDeleteItem: (id: string) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-card">
      <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
        <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-700">
          <tr>
            <th className="px-4 py-3">Item</th>
            <th className="px-4 py-3">Type</th>
            <th className="px-4 py-3">Reporter</th>
            <th className="px-4 py-3">Location</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3">Privacy</th>
            <th className="px-4 py-3">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map((item) => (
            <tr key={item.id} className="hover:bg-slate-50/60">
              <td className="px-4 py-3">
                <p className="font-semibold text-navy-900">{item.itemName}</p>
                <p className="text-xs text-slate-600">{item.category}</p>
              </td>
              <td className="px-4 py-3">
                <ItemTypeBadge type={item.type} />
              </td>
              <td className="px-4 py-3 text-xs text-slate-700">{item.reporterName}</td>
              <td className="px-4 py-3 text-xs text-slate-700">
                {item.location.areaLabel}
                {item.location.exactSpot && (
                  <span className="block text-[11px] text-slate-600">
                    Exact: {item.location.exactSpot}
                  </span>
                )}
              </td>
              <td className="px-4 py-3">
                <select
                  aria-label={`Status for ${item.itemName}`}
                  value={item.status}
                  disabled={busyId === item.id}
                  onChange={(e) =>
                    onStatusChange(item.id, e.target.value as ItemStatus)
                  }
                  className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-medium text-navy-900"
                >
                  <option value="active">Active</option>
                  <option value="under_review">Under Review</option>
                  <option value="matched">Matched</option>
                  <option value="recovered">Recovered</option>
                  <option value="archived">Archived</option>
                </select>
              </td>
              <td className="px-4 py-3">
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => onToggleSensitive(item)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    item.isSensitiveOrValuable
                      ? 'bg-amber-100 text-amber-950'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {item.isSensitiveOrValuable ? 'Sensitive' : 'Standard'}
                </button>
              </td>
              <td className="px-4 py-3">
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => onDeleteItem(item.id)}
                  aria-label={`Delete report ${item.itemName}`}
                  className="rounded-lg p-1.5 text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
