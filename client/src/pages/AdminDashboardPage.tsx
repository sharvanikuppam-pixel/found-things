import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  ClipboardCheck,
  FileText,
  History,
  ShieldCheck,
} from 'lucide-react';
import type {
  AdminDashboardStats,
  AuditLogRecord,
  ClaimStatus,
  ItemReport,
  ItemStatus,
} from '@lost-found/shared';
import { AdminAnalyticsTab } from '../components/admin/AdminAnalyticsTab';
import { AdminAuditLogsTab } from '../components/admin/AdminAuditLogsTab';
import {
  AdminClaimsTab,
  type AdminClaimRow,
} from '../components/admin/AdminClaimsTab';
import { AdminReportsTab } from '../components/admin/AdminReportsTab';
import { api, ApiError } from '../lib/api';

type AdminTab = 'claims' | 'reports' | 'analytics' | 'audit';

const ADMIN_TABS: Array<{ id: AdminTab; label: string; icon: typeof ClipboardCheck }> = [
  { id: 'claims', label: 'Claim Review', icon: ClipboardCheck },
  { id: 'reports', label: 'Report Management', icon: FileText },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'audit', label: 'Audit Logs', icon: History },
];

export function AdminDashboardPage() {
  const [tab, setTab] = useState<AdminTab>('claims');
  const [analytics, setAnalytics] = useState<AdminDashboardStats | null>(null);
  const [claims, setClaims] = useState<AdminClaimRow[]>([]);
  const [items, setItems] = useState<ItemReport[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [claimStatusFilter, setClaimStatusFilter] = useState<ClaimStatus | ''>('pending');
  const [loading, setLoading] = useState(true);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [analyticsRes, claimsRes, itemsRes, logsRes] = await Promise.all([
        api.getAdminAnalytics(),
        api.getAdminClaims(claimStatusFilter || undefined),
        api.getAdminItems(),
        api.getAuditLogs(),
      ]);
      setAnalytics(analyticsRes.analytics);
      setClaims(claimsRes.claims);
      setItems(itemsRes.items);
      setAuditLogs(logsRes.logs);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to load admin console data.'
      );
    } finally {
      setLoading(false);
    }
  }, [claimStatusFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleReviewClaim = async (
    claimId: string,
    decision: 'approved' | 'rejected' | 'recovered',
    notesInput: string
  ) => {
    const note =
      notesInput.trim() ||
      (decision === 'approved'
        ? 'Ownership details verified against finder report.'
        : decision === 'recovered'
          ? 'Item handover completed and confirmed.'
          : 'Verification details did not match item record.');

    setActionBusyId(claimId);
    setError(null);
    try {
      await api.reviewClaim(claimId, decision, note);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update claim.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleItemStatusChange = async (id: string, status: ItemStatus) => {
    setActionBusyId(id);
    try {
      await api.adminUpdateItem(id, { status });
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update item.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleToggleSensitive = async (item: ItemReport) => {
    setActionBusyId(item.id);
    try {
      await api.adminUpdateItem(item.id, {
        status: item.status,
        isSensitiveOrValuable: !item.isSensitiveOrValuable,
      });
      await loadAll();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to update sensitivity flag.'
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const handleDeleteItem = async (id: string) => {
    setActionBusyId(id);
    try {
      await api.adminDeleteItem(id);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete item.');
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-brand-blue">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          Administrator Operations Console
        </p>
        <h1 className="mt-1 text-3xl font-extrabold text-navy-900">
          Verification &amp; Analytics Dashboard
        </h1>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
        >
          {error}
        </div>
      )}

      {analytics && (
        <div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'Total Reports', value: analytics.totalReports, tone: 'text-navy-900' },
            { label: 'Lost Items', value: analytics.lostItems, tone: 'text-amber-800' },
            { label: 'Found Items', value: analytics.foundItems, tone: 'text-cyan-800' },
            { label: 'Potential Matches', value: analytics.potentialMatches, tone: 'text-brand-blue' },
            { label: 'Pending Claims', value: analytics.pendingClaims, tone: 'text-rose-800' },
            { label: 'Recovered Items', value: analytics.recoveredItems, tone: 'text-emerald-800' },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                {kpi.label}
              </p>
              <p className={`mt-1.5 text-2xl font-extrabold ${kpi.tone}`}>{kpi.value}</p>
            </div>
          ))}
        </div>
      )}

      <div
        className="mt-8 flex flex-wrap gap-2 border-b border-slate-200 pb-3"
        role="tablist"
        aria-label="Admin sections"
      >
        {ADMIN_TABS.map((t, index) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              id={`admin-tab-${t.id}`}
              role="tab"
              aria-selected={active}
              aria-controls={`admin-panel-${t.id}`}
              type="button"
              onClick={() => setTab(t.id)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') {
                  setTab(ADMIN_TABS[(index + 1) % ADMIN_TABS.length].id);
                } else if (e.key === 'ArrowLeft') {
                  setTab(
                    ADMIN_TABS[(index - 1 + ADMIN_TABS.length) % ADMIN_TABS.length].id
                  );
                }
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                active
                  ? 'bg-navy-900 text-white'
                  : 'bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {t.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div
          className="mt-8 space-y-4"
          role="status"
          aria-label="Loading admin console"
        >
          {[1, 2].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-2xl bg-slate-200" />
          ))}
        </div>
      ) : (
        <div
          className="mt-8"
          role="tabpanel"
          id={`admin-panel-${tab}`}
          aria-labelledby={`admin-tab-${tab}`}
        >
          {tab === 'claims' && (
            <AdminClaimsTab
              claims={claims}
              claimStatusFilter={claimStatusFilter}
              onFilterChange={setClaimStatusFilter}
              onReviewClaim={(id, decision, notes) =>
                void handleReviewClaim(id, decision, notes)
              }
              busyId={actionBusyId}
            />
          )}

          {tab === 'reports' && (
            <AdminReportsTab
              items={items}
              busyId={actionBusyId}
              onStatusChange={(id, status) => void handleItemStatusChange(id, status)}
              onToggleSensitive={(item) => void handleToggleSensitive(item)}
              onDeleteItem={(id) => void handleDeleteItem(id)}
            />
          )}

          {tab === 'analytics' && analytics && (
            <AdminAnalyticsTab analytics={analytics} />
          )}

          {tab === 'audit' && <AdminAuditLogsTab logs={auditLogs} />}
        </div>
      )}
    </div>
  );
}
