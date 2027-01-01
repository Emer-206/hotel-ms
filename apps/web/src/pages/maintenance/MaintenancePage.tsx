import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';

type RequestRow = {
  id: string; requestNumber: string; roomId: string | null; roomNumber: string | null;
  locationText: string | null; title: string; description: string | null;
  priority: string; status: string; reportedByEmail: string | null;
  assignedToEmail: string | null; technicianNotes: string | null;
  completedAt: string | null; createdAt: string;
};
type Room = { id: string; roomNumber: string; status: string };

export function MaintenancePage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('rooms.configure');
  const qc = useQueryClient();
  const [showNew, setShowNew] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');

  const q = useQuery({
    queryKey: ['maint-requests', statusFilter],
    queryFn: () => apiFetch<{ data: RequestRow[] }>(`/api/maintenance/requests${statusFilter ? `?status=${statusFilter}` : ''}`)
  });
  const rows = q.data?.data ?? [];

  const updateMut = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      apiFetch(`/api/maintenance/requests/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['maint-requests'] })
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Maintenance</h1>
          <p className="text-sm text-slate-500 mt-1">Report, assign and track repairs.</p>
        </div>
        {canManage && (
          <button onClick={() => setShowNew(true)} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">
            <Plus className="h-4 w-4" /> New Request
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {['', 'open', 'in_progress', 'completed', 'cancelled'].map((s) => (
          <button key={s || 'all'} onClick={() => setStatusFilter(s)} className={`rounded-lg px-3 py-1.5 text-xs capitalize ${statusFilter === s ? 'bg-slate-900 text-white' : 'border border-slate-300 text-slate-700'}`}>
            {s === '' ? 'All' : s.replace('_', ' ')}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Request #</th><th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">Room / Location</th><th className="px-4 py-3">Priority</th>
              <th className="px-4 py-3">Status</th><th className="px-4 py-3">Reported</th>
              <th className="px-4 py-3">Assigned</th><th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-2.5 font-mono text-xs">{r.requestNumber}</td>
                <td className="px-4 py-2.5">
                  <div className="font-medium">{r.title}</div>
                  <div className="text-xs text-slate-500">{r.description ?? ''}</div>
                </td>
                <td className="px-4 py-2.5 text-slate-600">{r.roomNumber ?? r.locationText ?? '—'}</td>
                <td className="px-4 py-2.5 capitalize text-xs">{r.priority}</td>
                <td className="px-4 py-2.5">
                  <span className={`rounded-full px-2 py-0.5 text-xs capitalize ${
                    r.status === 'completed' ? 'bg-emerald-50 text-emerald-700' :
                    r.status === 'in_progress' ? 'bg-blue-50 text-blue-700' :
                    r.status === 'cancelled' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'}`}>
                    {r.status.replace('_', ' ')}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-xs text-slate-500">{r.reportedByEmail ?? '—'}</td>
                <td className="px-4 py-2.5 text-xs text-slate-500">{r.assignedToEmail ?? '—'}</td>
                <td className="px-4 py-2.5 text-right space-x-2">
                  {canManage && r.status === 'open' && (
                    <button onClick={() => updateMut.mutate({ id: r.id, body: { status: 'in_progress' } })} className="text-xs text-blue-700">Start</button>
                  )}
                  {canManage && r.status !== 'completed' && r.status !== 'cancelled' && (
                    <button onClick={() => updateMut.mutate({ id: r.id, body: { status: 'completed', technicianNotes: 'Completed' } })} className="text-xs text-emerald-700">Complete</button>
                  )}
                  {canManage && r.status === 'open' && (
                    <button onClick={() => updateMut.mutate({ id: r.id, body: { status: 'cancelled' } })} className="text-xs text-red-600">Cancel</button>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500">No maintenance requests.</td></tr>}
          </tbody>
        </table>
      </div>

      {showNew && (
        <NewMaintenanceModal
          onClose={() => setShowNew(false)}
          onCreated={() => { setShowNew(false); qc.invalidateQueries({ queryKey: ['maint-requests'] }); }}
        />
      )}
    </div>
  );
}

function NewMaintenanceModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const roomsQ = useQuery({ queryKey: ['acc-rooms'], queryFn: () => apiFetch<{ data: Room[] }>('/api/accommodation/rooms') });
  const [roomId, setRoomId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('normal');

  const mut = useMutation({
    mutationFn: () => apiFetch('/api/maintenance/requests', {
      method: 'POST',
      body: JSON.stringify({ roomId: roomId || null, title: title.trim(), description: description.trim() || null, priority })
    }),
    onSuccess: onCreated
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); mut.mutate(); }} className="w-full max-w-lg bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">New Maintenance Request</h2>
          <button type="button" onClick={onClose} className="text-sm text-slate-500">Close</button>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Room (optional)</label>
          <select value={roomId} onChange={(e) => setRoomId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
            <option value="">— None —</option>
            {(roomsQ.data?.data ?? []).map((r) => <option key={r.id} value={r.id}>Room {r.roomNumber} ({r.status})</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Title</label>
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Faulty water heater" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
          <input value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Priority</label>
          <select value={priority} onChange={(e) => setPriority(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
            <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option>
          </select>
        </div>
        {mut.isError && <div className="text-sm text-red-600">{(mut.error as Error).message}</div>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
          <button type="submit" disabled={mut.isPending || !title.trim()} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2 disabled:opacity-60">
            {mut.isPending ? 'Saving…' : 'Create'}
          </button>
        </div>
      </form>
    </div>
  );
}