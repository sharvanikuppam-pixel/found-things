import type { AuditLogRecord } from '@lost-found/shared';

export function AdminAuditLogsTab({ logs }: { logs: AuditLogRecord[] }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-card">
      <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
        <thead className="bg-slate-50 font-bold uppercase tracking-wider text-slate-700">
          <tr>
            <th className="px-4 py-3">Timestamp</th>
            <th className="px-4 py-3">Actor</th>
            <th className="px-4 py-3">Action</th>
            <th className="px-4 py-3">Target</th>
            <th className="px-4 py-3">Details</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {logs.map((log) => (
            <tr key={log.id}>
              <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                {new Date(log.createdAt).toLocaleString()}
              </td>
              <td className="px-4 py-3 font-medium text-navy-900">
                {log.actorEmail || log.actorId} ({log.actorRole})
              </td>
              <td className="px-4 py-3 font-semibold text-brand-blue">
                {log.action}
              </td>
              <td className="px-4 py-3 font-mono text-slate-600">
                {log.targetType}:{log.targetId.slice(0, 8)}
              </td>
              <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                {JSON.stringify(log.details)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
