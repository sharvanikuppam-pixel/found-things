import type { AdminDashboardStats } from '@lost-found/shared';

export function AdminAnalyticsTab({
  analytics,
}: {
  analytics: AdminDashboardStats;
}) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
        <h2 className="text-lg font-bold text-navy-900">
          Recovery Rate &amp; Case Status
        </h2>
        <div className="mt-4 rounded-xl bg-navy-900 p-5 text-white">
          <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
            Overall Recovery Rate
          </p>
          <p className="mt-1 text-4xl font-extrabold">
            {analytics.recoveryRatePercent}%
          </p>
          <div
            role="progressbar"
            aria-valuenow={analytics.recoveryRatePercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Overall recovery rate"
            className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-navy-700"
          >
            <div
              className="h-full rounded-full bg-brand-cyan"
              style={{ width: `${analytics.recoveryRatePercent}%` }}
            />
          </div>
        </div>

        <dl className="mt-5 space-y-3">
          {Object.entries(analytics.statusBreakdown).map(([status, count]) => {
            const pct =
              analytics.totalReports > 0
                ? Math.round((count / analytics.totalReports) * 100)
                : 0;
            return (
              <div key={status}>
                <div className="flex justify-between text-xs font-semibold text-navy-900">
                  <span className="capitalize">{status.replace('_', ' ')}</span>
                  <span>
                    {count} ({pct}%)
                  </span>
                </div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-brand-blue"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </dl>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
        <h2 className="text-lg font-bold text-navy-900">Category Distribution</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 font-bold uppercase text-slate-700">
              <tr>
                <th className="px-3 py-2">Category</th>
                <th className="px-3 py-2">Lost</th>
                <th className="px-3 py-2">Found</th>
                <th className="px-3 py-2">Recovered</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {analytics.categoryBreakdown.map((row) => (
                <tr key={row.category}>
                  <td className="px-3 py-2 font-semibold text-navy-900">
                    {row.category}
                  </td>
                  <td className="px-3 py-2 text-amber-800">{row.lost}</td>
                  <td className="px-3 py-2 text-cyan-800">{row.found}</td>
                  <td className="px-3 py-2 font-bold text-emerald-800">
                    {row.recovered}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
