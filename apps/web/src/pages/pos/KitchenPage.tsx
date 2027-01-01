import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { useEffect } from 'react';
import { beep } from '../../lib/print';

type Ticket = {
  id: string; ticketNumber: string; orderId: string; orderNumber: string; orderType: string;
  tableName: string | null; guestName: string | null; status: string; notes: string | null;
  createdAt: string; startedAt: string | null; readyAt: string | null; completedAt: string | null;
  items: { id: string; name: string; quantity: number; notes: string | null }[];
};

export function KitchenPage() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['kitchen-tickets'],
    queryFn: () => apiFetch<{ data: Ticket[] }>('/api/pos/kitchen/tickets'),
    refetchInterval: 5000
  });
  const updateMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => apiFetch(`/api/pos/kitchen/tickets/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['kitchen-tickets'] })
  });
  const tickets = query.data?.data ?? [];

  useEffect(() => {
    const pending = tickets.filter((t) => t.status === 'pending').length;
    const prev = Number(localStorage.getItem('kitchen_pending_count') || '0');
    if (pending > prev) beep();
    localStorage.setItem('kitchen_pending_count', String(pending));
  }, [tickets]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Kitchen Display</h1>
          <p className="text-sm text-slate-500 mt-1">Active tickets from POS. Auto-refreshes every 5 seconds.</p>
        </div>
        <button onClick={() => queryClient.invalidateQueries({ queryKey: ['kitchen-tickets'] })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">Refresh</button>
      </div>
      {updateMut.isError && <div className="text-sm text-red-600">{(updateMut.error as Error).message}</div>}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {tickets.map((t) => (
          <div key={t.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-semibold text-slate-900">{t.ticketNumber}</div>
                <div className="text-xs text-slate-500">{t.orderNumber} · {t.orderType.replace(/_/g, ' ')}{t.tableName ? ` · ${t.tableName}` : ''}</div>
              </div>
              <span className={`rounded-full px-2 py-0.5 text-xs capitalize ${t.status === 'pending' ? 'bg-amber-50 text-amber-700' : t.status === 'preparing' ? 'bg-blue-50 text-blue-700' : t.status === 'ready' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{t.status}</span>
            </div>
            <div className="text-xs text-slate-500">{new Date(t.createdAt).toLocaleTimeString()}</div>
            <ul className="space-y-1 text-sm">
              {t.items.map((it) => (
                <li key={it.id} className="flex justify-between border-b border-slate-100 pb-1">
                  <span>{it.name}{it.notes ? <span className="text-xs text-amber-700"> — {it.notes}</span> : null}</span>
                  <span className="font-medium">×{it.quantity}</span>
                </li>
              ))}
            </ul>
            <div className="flex gap-2 pt-1">
              {t.status === 'pending' && <button onClick={() => updateMut.mutate({ id: t.id, status: 'preparing' })} disabled={updateMut.isPending} className="rounded-lg bg-blue-600 text-white text-xs px-3 py-1.5">Start Preparing</button>}
              {t.status === 'preparing' && <button onClick={() => updateMut.mutate({ id: t.id, status: 'ready' })} disabled={updateMut.isPending} className="rounded-lg bg-emerald-600 text-white text-xs px-3 py-1.5">Mark Ready</button>}
              {t.status === 'ready' && <button onClick={() => updateMut.mutate({ id: t.id, status: 'completed' })} disabled={updateMut.isPending} className="rounded-lg bg-slate-900 text-white text-xs px-3 py-1.5">Complete</button>}
            </div>
          </div>
        ))}
        {tickets.length === 0 && <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 md:col-span-2 lg:col-span-3">No active tickets.</div>}
      </div>
    </div>
  );
}