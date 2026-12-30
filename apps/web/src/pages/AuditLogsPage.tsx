import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';

type AuditRow = {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  userId: string | null;
  ip: string | null;
  createdAt: string;
};

export function AuditLogsPage() {
  const [entityType, setEntityType] = useState('');
  const [action, setAction] = useState('');

  const query = useQuery({
    queryKey: ['audit-logs', entityType, action],
    queryFn: () => {
      const params = new URLSearchParams({ limit: '100' });
      if (entityType) params.set('entityType', entityType);
      if (action.trim()) params.set('action', action.trim());
      return apiFetch<{ data: AuditRow[] }>(`/api/audit-logs?${params.toString()}`);
    }
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Audit Logs</h1>
        <p className="text-sm text-slate-500 mt-1">Sensitive actions recorded per hotel with user, entity and IP.</p>
      </div>

      <div className="flex flex-wrap gap-3">
        <select
          value={entityType}
          onChange={(e) => setEntityType(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
        >
          <option value="">All entities</option>
          <option value="employee">Employee</option>
          <option value="department">Department</option>
          <option value="role">Role</option>
          <option value="hotel_settings">Settings</option>
          <option value="auth">Auth</option>
        </select>
        <input
          value={action}
          onChange={(e) => setAction(e.target.value)}
          placeholder="Filter action (e.g. employee.create)"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm w-64"
        />
      </div>

      {query.isLoading && <div className="text-sm text-slate-500">Loading logs…</div>}
      {query.isError && <div className="text-sm text-red-600">Unable to load audit logs.</div>}

      {query.data && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {query.data.data.map((row) => (
                <tr key={row.id}>
                  <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">
                    {new Date(row.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{row.action}</td>
                  <td className="px-4 py-2.5 text-slate-600 text-xs font-mono">
                    {row.entityType ?? '—'}
                    {row.entityId ? ` · ${row.entityId.slice(0, 8)}…` : ''}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 text-xs font-mono">
                    {row.userId ? `${row.userId.slice(0, 8)}…` : '—'}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{row.ip ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {query.data.data.length === 0 && (
            <div className="p-6 text-sm text-slate-500">No audit entries match.</div>
          )}
        </div>
      )}
    </div>
  );
}