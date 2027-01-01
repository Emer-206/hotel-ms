import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Wallet, ArrowDownToLine, ArrowUpFromLine, HandCoins, AlertTriangle } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';

type SessionRow = {
  id: string; tillNumber: string; cashierName: string | null; status: string;
  openingFloat: number; expectedClosing: number | null; countedClosing: number | null; variance: number | null;
  openedAt: string; closedAt: string | null;
};
type TxRow = {
  id: string; transactionType: string; amount: number; direction: string;
  referenceType: string | null; referenceId: string | null;
  description: string | null; occurredAt: string;
};
type SessionDetail = {
  session: SessionRow & { cashierUserId: string; notes: string | null; varianceReason: string | null };
  transactions: TxRow[];
  summary: {
    openingFloat: number; totalIn: number; totalOut: number; expectedClosing: number;
    countedClosing: number | null; variance: number | null; breakdown: Record<string, number>;
  };
};
type Handover = {
  id: string; handoverNumber: string; fromUserId: string; fromUserEmail: string | null;
  amount: number; status: string; orderId: string | null; orderNumber: string | null;
  notes: string | null; collectedAt: string; confirmedAt: string | null;
};

export function TillPage() {
  const { hasPermission } = useAuth();
  const canOpen = hasPermission('cashier.till.open');
  const canClose = hasPermission('cashier.till.close');
  const canRecord = hasPermission('cashier.payment.record');
  const canHandover = hasPermission('cashier.handover');

  const [tab, setTab] = useState<'session' | 'handovers' | 'history'>('session');
  const [openingFloat, setOpeningFloat] = useState('0');
  const [businessDate, setBusinessDate] = useState(new Date().toISOString().slice(0, 10));
  const [openNotes, setOpenNotes] = useState('');
  const [txType, setTxType] = useState('cash_expense');
  const [txAmount, setTxAmount] = useState('');
  const [txDesc, setTxDesc] = useState('');
  const [txRef, setTxRef] = useState('');
  const [counted, setCounted] = useState('');
  const [varianceReason, setVarianceReason] = useState('');

  const queryClient = useQueryClient();

  const currentQuery = useQuery({
    queryKey: ['till-current'],
    queryFn: () => apiFetch<{ data: SessionDetail | null }>('/api/till/sessions/current'),
    enabled: canOpen
  });
  const historyQuery = useQuery({
    queryKey: ['till-sessions'],
    queryFn: () => apiFetch<{ data: SessionRow[] }>('/api/till/sessions'),
    enabled: canOpen
  });
  const handoversQuery = useQuery({
    queryKey: ['till-handovers'],
    queryFn: () => apiFetch<{ data: Handover[] }>('/api/till/handovers'),
    enabled: canHandover
  });

  const openMut = useMutation({
    mutationFn: () => apiFetch('/api/till/sessions/open', {
      method: 'POST',
      body: JSON.stringify({ openingFloat: Number(openingFloat) || 0, businessDate, notes: openNotes.trim() || null })
    }),
    onSuccess: () => {
      setOpeningFloat('0'); setOpenNotes('');
      queryClient.invalidateQueries({ queryKey: ['till-current'] });
      queryClient.invalidateQueries({ queryKey: ['till-sessions'] });
    }
  });

  const txMut = useMutation({
    mutationFn: (sessionId: string) => apiFetch(`/api/till/sessions/${sessionId}/transactions`, {
      method: 'POST',
      body: JSON.stringify({ transactionType: txType, amount: Number(txAmount), description: txDesc.trim(), reference: txRef.trim() || null })
    }),
    onSuccess: () => {
      setTxAmount(''); setTxDesc(''); setTxRef('');
      queryClient.invalidateQueries({ queryKey: ['till-current'] });
    }
  });

  const closeMut = useMutation({
    mutationFn: (sessionId: string) => apiFetch(`/api/till/sessions/${sessionId}/close`, {
      method: 'POST',
      body: JSON.stringify({ countedClosing: Number(counted), varianceReason: varianceReason.trim() || null })
    }),
    onSuccess: () => {
      setCounted(''); setVarianceReason('');
      queryClient.invalidateQueries({ queryKey: ['till-current'] });
      queryClient.invalidateQueries({ queryKey: ['till-sessions'] });
    }
  });

  const confirmMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/till/handovers/${id}/confirm`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['till-handovers'] });
      queryClient.invalidateQueries({ queryKey: ['till-current'] });
    }
  });
  const cancelMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/till/handovers/${id}/cancel`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['till-handovers'] })
  });

  const current = currentQuery.data?.data ?? null;
  const handovers = handoversQuery.data?.data ?? [];
  const pendingHandovers = handovers.filter((h) => h.status === 'pending');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Cashier — Till</h1>
        <p className="text-sm text-slate-500 mt-1">Physical cash tracking (account 1000). GL posting occurs in Phase 6.</p>
      </div>

      <div className="flex gap-2 border-b border-slate-200">
        {[
          { key: 'session', label: 'Session' },
          { key: 'handovers', label: `Handovers${canHandover ? ` (${pendingHandovers.length})` : ''}` },
          { key: 'history', label: 'History' }
        ].map((t) => (
          <button key={t.key} onClick={() => setTab(t.key as any)} className={`px-4 py-2 text-sm border-b-2 -mb-px ${tab === t.key ? 'border-slate-900 text-slate-900 font-medium' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{t.label}</button>
        ))}
      </div>

      {tab === 'session' && (
        <>
          {!current && canOpen && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 uppercase tracking-wide">Open Till Session</h2>
              <p className="text-xs text-slate-500">Opening float = physical cash already in the drawer. No GL entry.</p>
              <div className="flex flex-wrap gap-3 items-end">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Opening float (UGX)</label>
                  <input type="number" min="0" step="100" value={openingFloat} onChange={(e) => setOpeningFloat(e.target.value)} className="w-40 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Business date</label>
                  <input type="date" value={businessDate} onChange={(e) => setBusinessDate(e.target.value)} className="w-40 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
                  <input value={openNotes} onChange={(e) => setOpenNotes(e.target.value)} className="w-64 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <button onClick={() => openMut.mutate()} disabled={openMut.isPending} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2 disabled:opacity-60">
                  {openMut.isPending ? 'Opening…' : 'Open Till'}
                </button>
              </div>
              {openMut.isError && <div className="text-sm text-red-600">{(openMut.error as Error).message}</div>}
            </div>
          )}
          {!current && !canOpen && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">You do not have permission to open a till.</div>
          )}

          {current && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Wallet className="h-5 w-5 text-teal-700" />
                  <h2 className="text-lg font-semibold text-slate-900">{current.session.tillNumber}</h2>
                  <span className="rounded-full bg-emerald-50 text-emerald-700 px-2 py-0.5 text-xs font-medium">OPEN</span>
                  <span className="text-xs text-slate-500">business date {(current.session as any).businessDate ?? '—'} · opened {new Date(current.session.openedAt).toLocaleString()}</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">Opening float</div><div className="text-lg font-semibold text-slate-900">{current.summary.openingFloat.toLocaleString()}</div></div>
                  <div className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500 inline-flex items-center gap-1"><ArrowDownToLine className="h-3 w-3" /> Cash in</div><div className="text-lg font-semibold text-emerald-700">+{current.summary.totalIn.toLocaleString()}</div></div>
                  <div className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500 inline-flex items-center gap-1"><ArrowUpFromLine className="h-3 w-3" /> Cash out</div><div className="text-lg font-semibold text-red-700">−{current.summary.totalOut.toLocaleString()}</div></div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><div className="text-xs text-slate-500">Expected closing</div><div className="text-lg font-semibold text-slate-900">{current.summary.expectedClosing.toLocaleString()}</div></div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-100 p-3">
                    <div className="text-xs font-medium text-slate-600 mb-2">Breakdown</div>
                    <div className="space-y-1 text-xs">
                      {Object.entries(current.summary.breakdown).map(([k, v]) => (
                        <div key={k} className="flex justify-between"><span className="text-slate-600 capitalize">{k.replace(/_/g, ' ')}</span><span className="font-medium text-slate-900">{v.toLocaleString()}</span></div>
                      ))}
                      {Object.keys(current.summary.breakdown).length === 0 && <div className="text-slate-400">No transactions yet.</div>}
                    </div>
                  </div>

                  {canRecord && (
                    <div className="rounded-lg border border-slate-100 p-3 space-y-2">
                      <div className="text-xs font-medium text-slate-600">Record manual transaction</div>
                      <select value={txType} onChange={(e) => setTxType(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                        <option value="cash_expense">Cash expense (out)</option>
                        <option value="cash_refund">Cash refund (out)</option>
                        <option value="transfer_to_bank">Transfer to bank (out)</option>
                        <option value="transfer_to_office">Transfer to office cash (out)</option>
                        <option value="transfer_from_office">Transfer from office cash (in)</option>
                        <option value="transfer_from_bank">Transfer from bank (in)</option>
                        <option value="cash_receipt">Cash receipt (in)</option>
                        <option value="adjustment_in">Adjustment in (in)</option>
                        <option value="adjustment_out">Adjustment out (out)</option>
                      </select>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <input type="number" min="0" step="100" placeholder="Amount" value={txAmount} onChange={(e) => setTxAmount(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                        <input placeholder="Reference (optional)" value={txRef} onChange={(e) => setTxRef(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                      </div>
                      <input placeholder="Description (required)" value={txDesc} onChange={(e) => setTxDesc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                      <button onClick={() => txMut.mutate(current.session.id)} disabled={txMut.isPending || !txAmount || !txDesc.trim()} className="rounded-lg bg-slate-900 text-white text-sm px-3 py-1.5 disabled:opacity-60">
                        {txMut.isPending ? 'Recording…' : 'Add Transaction'}
                      </button>
                      {txMut.isError && <div className="text-xs text-red-600">{(txMut.error as Error).message}</div>}
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white">
                <div className="px-4 py-3 border-b border-slate-100 text-sm font-semibold text-slate-900">Transactions ({current.transactions.length})</div>
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr><th className="px-4 py-2">Time</th><th className="px-4 py-2">Type</th><th className="px-4 py-2">Description</th><th className="px-4 py-2 text-right">Amount</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {current.transactions.map((t) => (
                      <tr key={t.id}>
                        <td className="px-4 py-2.5 text-xs text-slate-500">{new Date(t.occurredAt).toLocaleString()}</td>
                        <td className="px-4 py-2.5 text-xs capitalize">{t.transactionType.replace(/_/g, ' ')}</td>
                        <td className="px-4 py-2.5 text-slate-700">{t.description}</td>
                        <td className={`px-4 py-2.5 text-right font-medium ${t.direction === 'in' ? 'text-emerald-700' : 'text-red-700'}`}>{t.direction === 'in' ? '+' : '−'}{t.amount.toLocaleString()}</td>
                      </tr>
                    ))}
                    {current.transactions.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-center text-sm text-slate-500">No transactions yet.</td></tr>}
                  </tbody>
                </table>
              </div>

              {canClose && (
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900 uppercase tracking-wide flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" /> Close Till</h2>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Counted cash (UGX)</label>
                      <input type="number" min="0" step="100" value={counted} onChange={(e) => setCounted(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-600 mb-1">Variance reason (if any)</label>
                      <input value={varianceReason} onChange={(e) => setVarianceReason(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    </div>
                  </div>
                  {counted !== '' && (
                    <div className="text-sm">
                      Expected: <span className="font-medium">{current.summary.expectedClosing.toLocaleString()}</span> · Counted: <span className="font-medium">{Number(counted).toLocaleString()}</span> ·
                      Variance: <span className={`font-medium ${Number(counted) - current.summary.expectedClosing < 0 ? 'text-red-700' : Number(counted) - current.summary.expectedClosing > 0 ? 'text-emerald-700' : 'text-slate-700'}`}>
                        {(Number(counted) - current.summary.expectedClosing).toLocaleString()}
                      </span>
                    </div>
                  )}
                  <button onClick={() => closeMut.mutate(current.session.id)} disabled={closeMut.isPending || counted === ''} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2 disabled:opacity-60">
                    {closeMut.isPending ? 'Closing…' : 'Close Till'}
                  </button>
                  {closeMut.isError && <div className="text-sm text-red-600">{(closeMut.error as Error).message}</div>}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {tab === 'handovers' && canHandover && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="px-4 py-3 border-b border-slate-100 text-sm font-semibold text-slate-900 flex items-center gap-2"><HandCoins className="h-4 w-4" /> Pending Handovers ({pendingHandovers.length})</div>
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr><th className="px-4 py-2">Handover #</th><th className="px-4 py-2">From</th><th className="px-4 py-2">Order</th><th className="px-4 py-2 text-right">Amount</th><th className="px-4 py-2">Collected</th><th className="px-4 py-2 text-right">Action</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pendingHandovers.map((h) => (
                  <tr key={h.id}>
                    <td className="px-4 py-2.5 font-mono text-xs">{h.handoverNumber}</td>
                    <td className="px-4 py-2.5 text-slate-600">{h.fromUserEmail ?? '—'}</td>
                    <td className="px-4 py-2.5 text-slate-600">{h.orderNumber ?? '—'}</td>
                    <td className="px-4 py-2.5 text-right font-medium">{h.amount.toLocaleString()}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">{new Date(h.collectedAt).toLocaleString()}</td>
                    <td className="px-4 py-2.5 text-right space-x-2">
                      <button onClick={() => confirmMut.mutate(h.id)} disabled={confirmMut.isPending} className="rounded bg-emerald-700 text-white text-xs px-2 py-1">Confirm</button>
                      <button onClick={() => cancelMut.mutate(h.id)} disabled={cancelMut.isPending} className="rounded border border-slate-300 text-xs px-2 py-1">Cancel</button>
                    </td>
                  </tr>
                ))}
                {pendingHandovers.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-sm text-slate-500">No pending handovers.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="px-4 py-3 border-b border-slate-100 text-sm font-semibold text-slate-900">Recent History</div>
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr><th className="px-4 py-2">Handover #</th><th className="px-4 py-2">From</th><th className="px-4 py-2 text-right">Amount</th><th className="px-4 py-2">Status</th><th className="px-4 py-2">Confirmed</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {handovers.filter((h) => h.status !== 'pending').map((h) => (
                  <tr key={h.id}>
                    <td className="px-4 py-2.5 font-mono text-xs">{h.handoverNumber}</td>
                    <td className="px-4 py-2.5 text-slate-600">{h.fromUserEmail ?? '—'}</td>
                    <td className="px-4 py-2.5 text-right">{h.amount.toLocaleString()}</td>
                    <td className="px-4 py-2.5 capitalize text-xs">{h.status}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">{h.confirmedAt ? new Date(h.confirmedAt).toLocaleString() : '—'}</td>
                  </tr>
                ))}
                {handovers.filter((h) => h.status !== 'pending').length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-sm text-slate-500">No processed handovers yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {tab === 'handovers' && !canHandover && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">You do not have permission to confirm handovers.</div>
      )}

      {tab === 'history' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr><th className="px-4 py-3">Till #</th><th className="px-4 py-3">Cashier</th><th className="px-4 py-3">Opened</th><th className="px-4 py-3">Closed</th><th className="px-4 py-3 text-right">Float</th><th className="px-4 py-3 text-right">Expected</th><th className="px-4 py-3 text-right">Counted</th><th className="px-4 py-3 text-right">Variance</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(historyQuery.data?.data ?? []).map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-2.5 font-mono text-xs">{s.tillNumber}</td>
                  <td className="px-4 py-2.5 text-slate-600">{s.cashierName ?? '—'}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{new Date(s.openedAt).toLocaleString()}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{s.closedAt ? new Date(s.closedAt).toLocaleString() : '—'}</td>
                  <td className="px-4 py-2.5 text-right">{s.openingFloat.toLocaleString()}</td>
                  <td className="px-4 py-2.5 text-right">{s.expectedClosing !== null ? s.expectedClosing.toLocaleString() : '—'}</td>
                  <td className="px-4 py-2.5 text-right">{s.countedClosing !== null ? s.countedClosing.toLocaleString() : '—'}</td>
                  <td className={`px-4 py-2.5 text-right font-medium ${s.variance === null ? '' : s.variance < 0 ? 'text-red-700' : s.variance > 0 ? 'text-emerald-700' : 'text-slate-500'}`}>
                    {s.variance !== null ? s.variance.toLocaleString() : '—'}
                  </td>
                </tr>
              ))}
              {(historyQuery.data?.data ?? []).length === 0 && <tr><td colSpan={8} className="px-4 py-6 text-center text-sm text-slate-500">No sessions yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}