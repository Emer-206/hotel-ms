import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, CheckCircle2, XCircle } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';

type Account = { id: string; code: string; name: string; type: string; normalBalance: string; isActive: boolean };
type JournalEntry = { id: string; entryNumber: string; entryDate: string; description: string; referenceType: string | null; status: string; createdAt: string };
type JournalLine = { id: string; accountCode: string; accountName: string; debit: number; credit: number; memo: string | null };
type TrialRow = { accountId: string; code: string; name: string; type: string; debit: number; credit: number; net: number };
type Approval = { id: string; requestType: string; entityType: string; entityId: string | null; amount: number | null; reason: string; status: string; requestedByEmail: string | null; decidedByEmail: string | null; decidedAt: string | null; createdAt: string };

export function AccountingPage() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<'journal' | 'accounts' | 'trial' | 'gl' | 'balance-sheet' | 'cash-flow' | 'approvals'>('journal');
  const [openEntryId, setOpenEntryId] = useState<string | null>(null);
  const [showNewJE, setShowNewJE] = useState(false);

  const tabs = [
    { key: 'journal', label: 'Journal' },
    { key: 'accounts', label: 'Chart of Accounts' },
    { key: 'trial', label: 'Trial Balance' },
    { key: 'gl', label: 'General Ledger' },
    { key: 'balance-sheet', label: 'Balance Sheet' },
    { key: 'cash-flow', label: 'Cash Flow' },
    ...(hasPermission('approvals.view') ? [{ key: 'approvals', label: 'Approvals' }] : [])
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Accounting</h1>
          <p className="text-sm text-slate-500 mt-1">Double-entry ledger, trial balance and reversal approvals.</p>
        </div>
        {hasPermission('accounting.post') && (
          <button onClick={() => setShowNewJE(true)} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">
            <Plus className="h-4 w-4" /> Manual Journal Entry
          </button>
        )}
      </div>

      <div className="flex gap-2 border-b border-slate-200">
        {tabs.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key as any)} className={`px-4 py-2 text-sm border-b-2 -mb-px ${tab === t.key ? 'border-slate-900 text-slate-900 font-medium' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{t.label}</button>
        ))}
      </div>

      {tab === 'journal' && <JournalTab onOpen={setOpenEntryId} />}
      {tab === 'accounts' && <AccountsTab />}
      {tab === 'trial' && <TrialTab />}
      {tab === 'gl' && <GeneralLedgerTab />}
      {tab === 'balance-sheet' && <BalanceSheetTab />}
      {tab === 'cash-flow' && <CashFlowTab />}
      {tab === 'approvals' && <ApprovalsTab />}

      {openEntryId && <JournalDetailModal entryId={openEntryId} onClose={() => setOpenEntryId(null)} />}
      {showNewJE && <NewJournalModal onClose={() => setShowNewJE(false)} />}
    </div>
  );
}

function JournalTab({ onOpen }: { onOpen: (id: string) => void }) {
  const query = useQuery({ queryKey: ['acct-entries'], queryFn: () => apiFetch<{ data: JournalEntry[] }>('/api/accounting/journal-entries?limit=200') });
  const entries = query.data?.data ?? [];
  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
      <table className="w-full text-sm text-left">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500">
          <tr><th className="px-4 py-3">Entry #</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Description</th><th className="px-4 py-3">Reference</th><th className="px-4 py-3">Status</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {entries.map((e) => (
            <tr key={e.id} className="cursor-pointer hover:bg-slate-50" onClick={() => onOpen(e.id)}>
              <td className="px-4 py-2.5 font-mono text-xs">{e.entryNumber}</td>
              <td className="px-4 py-2.5 text-xs text-slate-500">{new Date(e.entryDate).toLocaleString()}</td>
              <td className="px-4 py-2.5">{e.description}</td>
              <td className="px-4 py-2.5 text-xs text-slate-500">{e.referenceType ?? '—'}</td>
              <td className="px-4 py-2.5"><span className={`rounded-full px-2 py-0.5 text-xs ${e.status === 'reversed' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>{e.status}</span></td>
            </tr>
          ))}
          {entries.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">No journal entries yet.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function AccountsTab() {
  const query = useQuery({ queryKey: ['acct-accounts'], queryFn: () => apiFetch<{ data: Account[] }>('/api/accounting/accounts') });
  const accounts = query.data?.data ?? [];
  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <table className="w-full text-sm text-left">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500">
          <tr><th className="px-4 py-3">Code</th><th className="px-4 py-3">Name</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Normal</th><th className="px-4 py-3">Status</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {accounts.map((a) => (
            <tr key={a.id}>
              <td className="px-4 py-2.5 font-mono text-xs">{a.code}</td>
              <td className="px-4 py-2.5">{a.name}</td>
              <td className="px-4 py-2.5 capitalize text-slate-600">{a.type}</td>
              <td className="px-4 py-2.5 capitalize text-slate-600">{a.normalBalance}</td>
              <td className="px-4 py-2.5"><span className={`rounded-full px-2 py-0.5 text-xs ${a.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{a.isActive ? 'Active' : 'Inactive'}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TrialTab() {
  const query = useQuery({ queryKey: ['acct-trial'], queryFn: () => apiFetch<{ data: TrialRow[]; summary: { totalDebit: number; totalCredit: number; difference: number } }>('/api/accounting/reports/trial-balance') });
  const rows = (query.data?.data ?? []).filter((r) => r.debit !== 0 || r.credit !== 0);
  const summary = query.data?.summary;
  return (
    <div className="space-y-4">
      {summary && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-white p-3"><div className="text-xs text-slate-500">Total Debit</div><div className="text-lg font-semibold">{summary.totalDebit.toLocaleString()}</div></div>
          <div className="rounded-lg border border-slate-200 bg-white p-3"><div className="text-xs text-slate-500">Total Credit</div><div className="text-lg font-semibold">{summary.totalCredit.toLocaleString()}</div></div>
          <div className={`rounded-lg border p-3 ${Math.abs(summary.difference) < 0.01 ? 'border-emerald-200 bg-emerald-50' : 'border-red-200 bg-red-50'}`}>
            <div className="text-xs text-slate-500">Difference</div><div className="text-lg font-semibold">{summary.difference.toLocaleString()}</div>
          </div>
        </div>
      )}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr><th className="px-4 py-3">Code</th><th className="px-4 py-3">Account</th><th className="px-4 py-3 text-right">Debit</th><th className="px-4 py-3 text-right">Credit</th><th className="px-4 py-3 text-right">Net</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.accountId}>
                <td className="px-4 py-2.5 font-mono text-xs">{r.code}</td>
                <td className="px-4 py-2.5">{r.name}</td>
                <td className="px-4 py-2.5 text-right">{r.debit.toLocaleString()}</td>
                <td className="px-4 py-2.5 text-right">{r.credit.toLocaleString()}</td>
                <td className={`px-4 py-2.5 text-right font-medium ${r.net < 0 ? 'text-emerald-700' : r.net > 0 ? 'text-slate-900' : 'text-slate-400'}`}>{r.net.toLocaleString()}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">No posted entries yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ApprovalsTab() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canDecide = hasPermission('approvals.decide');
  const query = useQuery({ queryKey: ['acct-approvals'], queryFn: () => apiFetch<{ data: Approval[] }>('/api/accounting/approvals') });
  const decideMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'approve' | 'reject' }) =>
      apiFetch(`/api/accounting/approvals/${id}/${action}`, { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['acct-approvals'] })
  });
  const approvals = query.data?.data ?? [];
  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
      <table className="w-full text-sm text-left">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500">
          <tr><th className="px-4 py-3">Type</th><th className="px-4 py-3">Reason</th><th className="px-4 py-3">Requested by</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Action</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {approvals.map((a) => (
            <tr key={a.id}>
              <td className="px-4 py-2.5 capitalize text-xs">{a.requestType.replace(/_/g, ' ')}</td>
              <td className="px-4 py-2.5 text-slate-700">{a.reason}</td>
              <td className="px-4 py-2.5 text-xs text-slate-500">{a.requestedByEmail ?? '—'}</td>
              <td className="px-4 py-2.5 capitalize text-xs">{a.status}</td>
              <td className="px-4 py-2.5 text-right space-x-2">
                {a.status === 'pending' && canDecide && (
                  <>
                    <button onClick={() => decideMut.mutate({ id: a.id, action: 'approve' })} disabled={decideMut.isPending} className="inline-flex items-center gap-1 rounded bg-emerald-700 text-white text-xs px-2 py-1"><CheckCircle2 className="h-3 w-3" />Approve</button>
                    <button onClick={() => decideMut.mutate({ id: a.id, action: 'reject' })} disabled={decideMut.isPending} className="inline-flex items-center gap-1 rounded border border-slate-300 text-xs px-2 py-1"><XCircle className="h-3 w-3" />Reject</button>
                  </>
                )}
              </td>
            </tr>
          ))}
          {approvals.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">No approval requests.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function JournalDetailModal({ entryId, onClose }: { entryId: string; onClose: () => void }) {
  const { hasPermission } = useAuth();
  const canReverse = hasPermission('accounting.reverse');
  const [reason, setReason] = useState('');
  const query = useQuery({ queryKey: ['acct-entry', entryId], queryFn: () => apiFetch<{ entry: JournalEntry; lines: JournalLine[] }>(`/api/accounting/journal-entries/${entryId}`) });
  const reverseMut = useMutation({
    mutationFn: () => apiFetch(`/api/accounting/journal-entries/${entryId}/reversal-request`, { method: 'POST', body: JSON.stringify({ reason }) }),
    onSuccess: () => { setReason(''); onClose(); }
  });
  if (query.isLoading || !query.data) return <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"><div className="bg-white rounded-2xl p-6 text-sm text-slate-500">Loading…</div></div>;
  const { entry, lines } = query.data;
  const totalDebit = lines.reduce((s, l) => s + l.debit, 0);
  const totalCredit = lines.reduce((s, l) => s + l.credit, 0);
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-start justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-3xl bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-4 my-8">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">{entry.entryNumber} — {entry.status}</h2>
          <button onClick={onClose} className="text-sm text-slate-500">Close</button>
        </div>
        <div className="text-sm text-slate-600">{entry.description}</div>
        <div className="text-xs text-slate-500">{new Date(entry.entryDate).toLocaleString()} · {entry.referenceType ?? 'manual'}</div>
        <table className="w-full text-sm text-left border border-slate-200 rounded overflow-hidden">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Account</th><th className="px-3 py-2 text-right">Debit</th><th className="px-3 py-2 text-right">Credit</th><th className="px-3 py-2">Memo</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {lines.map((l) => (
              <tr key={l.id}>
                <td className="px-3 py-2">{l.accountCode} — {l.accountName}</td>
                <td className="px-3 py-2 text-right">{l.debit ? l.debit.toLocaleString() : ''}</td>
                <td className="px-3 py-2 text-right">{l.credit ? l.credit.toLocaleString() : ''}</td>
                <td className="px-3 py-2 text-xs text-slate-500">{l.memo ?? '—'}</td>
              </tr>
            ))}
            <tr className="bg-slate-50 font-medium">
              <td className="px-3 py-2">Totals</td>
              <td className="px-3 py-2 text-right">{totalDebit.toLocaleString()}</td>
              <td className="px-3 py-2 text-right">{totalCredit.toLocaleString()}</td>
              <td></td>
            </tr>
          </tbody>
        </table>
        {canReverse && entry.status === 'posted' && entry.referenceType !== 'reversal' && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2">
            <div className="text-sm font-medium text-amber-900">Request reversal</div>
            <div className="flex gap-2">
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for reversal" className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <button onClick={() => reverseMut.mutate()} disabled={reverseMut.isPending || reason.trim().length < 3} className="rounded-lg bg-slate-900 text-white text-sm px-3 py-2 disabled:opacity-60">Request</button>
            </div>
            {reverseMut.isError && <div className="text-sm text-red-600">{(reverseMut.error as Error).message}</div>}
          </div>
        )}
      </div>
    </div>
  );
}

type DraftLine = { accountCode: string; debit: string; credit: string; memo: string };

function NewJournalModal({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [description, setDescription] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([
    { accountCode: '', debit: '', credit: '', memo: '' },
    { accountCode: '', debit: '', credit: '', memo: '' }
  ]);
  const accountsQuery = useQuery({ queryKey: ['acct-accounts'], queryFn: () => apiFetch<{ data: Account[] }>('/api/accounting/accounts') });
  const accounts = accountsQuery.data?.data ?? [];

  const mut = useMutation({
    mutationFn: (payload: any) => apiFetch('/api/accounting/journal-entries', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['acct-entries'] }); queryClient.invalidateQueries({ queryKey: ['acct-trial'] }); onClose(); }
  });

  const totalDr = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const totalCr = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const balanced = Math.abs(totalDr - totalCr) < 0.01 && totalDr > 0;

  function submit(e: FormEvent) {
    e.preventDefault();
    mut.mutate({
      description,
      lines: lines
        .filter((l) => l.accountCode)
        .map((l) => ({ accountCode: l.accountCode, debit: Number(l.debit) || 0, credit: Number(l.credit) || 0, memo: l.memo.trim() || null }))
    });
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-start justify-center p-4 overflow-y-auto">
      <form onSubmit={submit} className="w-full max-w-3xl bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-4 my-8">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Manual Journal Entry</h2>
          <button type="button" onClick={onClose} className="text-sm text-slate-500">Close</button>
        </div>
        <input required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        <div className="space-y-2">
          {lines.map((l, idx) => (
            <div key={idx} className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] items-end">
              <select value={l.accountCode} onChange={(e) => setLines((p) => p.map((x, i) => i === idx ? { ...x, accountCode: e.target.value } : x))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                <option value="">Account…</option>
                {accounts.map((a) => <option key={a.id} value={a.code}>{a.code} — {a.name}</option>)}
              </select>
              <input type="number" step="0.01" min="0" placeholder="Debit" value={l.debit} onChange={(e) => setLines((p) => p.map((x, i) => i === idx ? { ...x, debit: e.target.value } : x))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input type="number" step="0.01" min="0" placeholder="Credit" value={l.credit} onChange={(e) => setLines((p) => p.map((x, i) => i === idx ? { ...x, credit: e.target.value } : x))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input placeholder="Memo" value={l.memo} onChange={(e) => setLines((p) => p.map((x, i) => i === idx ? { ...x, memo: e.target.value } : x))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <button type="button" onClick={() => setLines((p) => p.filter((_, i) => i !== idx))} className="pb-2 text-slate-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
          <button type="button" onClick={() => setLines((p) => [...p, { accountCode: '', debit: '', credit: '', memo: '' }])} className="inline-flex items-center gap-1 text-xs font-medium text-teal-700"><Plus className="h-3.5 w-3.5" /> Add line</button>
        </div>
        <div className="flex items-center justify-between text-sm">
          <div className="text-slate-600">Dr <span className="font-semibold">{totalDr.toLocaleString()}</span> · Cr <span className="font-semibold">{totalCr.toLocaleString()}</span></div>
          <div className={balanced ? 'text-emerald-700 font-medium' : 'text-red-600 font-medium'}>{balanced ? 'Balanced ✓' : 'Not balanced'}</div>
        </div>
        {mut.isError && <div className="text-sm text-red-600">{(mut.error as Error).message}</div>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
          <button type="submit" disabled={mut.isPending || !balanced} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2 disabled:opacity-60">{mut.isPending ? 'Posting…' : 'Post Entry'}</button>
        </div>
      </form>
    </div>
  );
}

function GeneralLedgerTab() {
  const accountsQ = useQuery({ queryKey: ['acct-accounts'], queryFn: () => apiFetch<{ data: Account[] }>('/api/accounting/accounts') });
  const accounts = accountsQ.data?.data ?? [];
  const [accountId, setAccountId] = useState('');
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const [from, setFrom] = useState(monthAgo);
  const [to, setTo] = useState(today);

  const qs = accountId
    ? `?accountId=${accountId}&from=${encodeURIComponent(from + 'T00:00:00.000Z')}&to=${encodeURIComponent(to + 'T23:59:59.999Z')}`
    : '';

  const q = useQuery({
    queryKey: ['acct-gl', qs],
    queryFn: () => apiFetch<any>(`/api/accounting/reports/general-ledger${qs}`),
    enabled: Boolean(accountId)
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[240px]">
          <label className="block text-xs font-medium text-slate-600 mb-1">Account</label>
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
            <option value="">Select account…</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">From</label>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">To</label>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
      </div>

      {!accountId && <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Select an account to view its ledger.</div>}
      {q.isLoading && <div className="text-sm text-slate-500">Loading ledger…</div>}
      {q.isError && <div className="text-sm text-red-600">Unable to load general ledger.</div>}

      {q.data?.data && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-xs text-slate-500">Account</div>
              <div className="text-sm font-semibold">{q.data.data.account.code} — {q.data.data.account.name}</div>
              <div className="text-xs text-slate-500 capitalize">{q.data.data.account.type} · {q.data.data.account.normalBalance}-normal</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-xs text-slate-500">Opening balance</div>
              <div className="text-sm font-semibold">{q.data.data.openingBalance.toLocaleString()}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="text-xs text-slate-500">Closing balance</div>
              <div className="text-sm font-semibold">{q.data.data.closingBalance.toLocaleString()}</div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Date</th><th className="px-3 py-2">Entry #</th>
                  <th className="px-3 py-2">Description</th><th className="px-3 py-2">Ref</th>
                  <th className="px-3 py-2 text-right">Debit</th><th className="px-3 py-2 text-right">Credit</th>
                  <th className="px-3 py-2 text-right">Running</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {q.data.data.lines.map((l: any) => (
                  <tr key={l.lineId}>
                    <td className="px-3 py-2 text-xs text-slate-500">{new Date(l.entryDate).toLocaleDateString()}</td>
                    <td className="px-3 py-2 font-mono text-xs">{l.entryNumber}</td>
                    <td className="px-3 py-2">{l.description}</td>
                    <td className="px-3 py-2 text-xs text-slate-500">{l.referenceType ?? '—'}</td>
                    <td className="px-3 py-2 text-right">{l.debit ? l.debit.toLocaleString() : ''}</td>
                    <td className="px-3 py-2 text-right">{l.credit ? l.credit.toLocaleString() : ''}</td>
                    <td className="px-3 py-2 text-right font-medium">{l.runningBalance.toLocaleString()}</td>
                  </tr>
                ))}
                {q.data.data.lines.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-500">No entries in range.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function BalanceSheetTab() {
  const today = new Date().toISOString().slice(0, 10);
  const [asOf, setAsOf] = useState(today);
  const qs = `?to=${encodeURIComponent(asOf + 'T23:59:59.999Z')}`;
  const q = useQuery({ queryKey: ['acct-bs', qs], queryFn: () => apiFetch<any>(`/api/accounting/reports/balance-sheet${qs}`) });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">As of</label>
          <input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
      </div>
      {q.isLoading && <div className="text-sm text-slate-500">Loading balance sheet…</div>}
      {q.isError && <div className="text-sm text-red-600">Unable to load balance sheet.</div>}
      {q.data?.data && (
        <>
          <div className={`rounded-xl border p-4 ${q.data.data.totals.balanced ? 'border-emerald-200 bg-emerald-50' : 'border-red-200 bg-red-50'}`}>
            <div className="flex flex-wrap items-center justify-between text-sm gap-2">
              <span>Total Assets: <strong>{q.data.data.totals.assets.toLocaleString()}</strong></span>
              <span>Liabilities + Equity: <strong>{q.data.data.totals.liabilitiesAndEquity.toLocaleString()}</strong></span>
              <span>Difference: <strong>{q.data.data.totals.difference.toLocaleString()}</strong></span>
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <BSBlock title="Assets" rows={q.data.data.assets.lines} total={q.data.data.assets.total} />
            <BSBlock title="Liabilities" rows={q.data.data.liabilities.lines} total={q.data.data.liabilities.total} />
          </div>
          <BSBlock
            title="Equity"
            rows={[...q.data.data.equity.lines, { code: '—', name: 'Current Period Earnings', amount: q.data.data.equity.retainedEarnings }]}
            total={q.data.data.equity.total}
          />
        </>
      )}
    </div>
  );
}

function BSBlock({ title, rows, total }: { title: string; rows: { code: string; name: string; amount: number }[]; total: number }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 text-sm font-semibold text-slate-900">{title}</div>
      <table className="w-full text-sm text-left">
        <tbody className="divide-y divide-slate-100">
          {rows.map((r, idx) => (
            <tr key={idx}><td className="px-3 py-2 font-mono text-xs">{r.code}</td><td className="px-3 py-2">{r.name}</td><td className="px-3 py-2 text-right">{r.amount.toLocaleString()}</td></tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={3} className="px-3 py-4 text-center text-slate-500">No balances.</td></tr>}
          <tr className="bg-slate-50 font-medium">
            <td className="px-3 py-2" colSpan={2}>Total {title}</td>
            <td className="px-3 py-2 text-right">{total.toLocaleString()}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function CashFlowTab() {
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const [from, setFrom] = useState(monthAgo);
  const [to, setTo] = useState(today);
  const qs = `?from=${encodeURIComponent(from + 'T00:00:00.000Z')}&to=${encodeURIComponent(to + 'T23:59:59.999Z')}`;
  const q = useQuery({ queryKey: ['acct-cf', qs], queryFn: () => apiFetch<any>(`/api/accounting/reports/cash-flow${qs}`) });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">From</label>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">To</label>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
      </div>
      {q.isLoading && <div className="text-sm text-slate-500">Loading cash flow…</div>}
      {q.isError && <div className="text-sm text-red-600">Unable to load cash flow.</div>}
      {q.data?.data && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-white p-3"><div className="text-xs text-slate-500">Opening cash</div><div className="text-sm font-semibold">{q.data.data.opening.toLocaleString()}</div></div>
            <div className="rounded-lg border border-slate-200 bg-white p-3"><div className="text-xs text-slate-500">Closing cash</div><div className="text-sm font-semibold">{q.data.data.closing.toLocaleString()}</div></div>
            <div className="rounded-lg border border-slate-200 bg-white p-3"><div className="text-xs text-slate-500">Net change</div><div className="text-sm font-semibold">{(q.data.data.closing - q.data.data.opening).toLocaleString()}</div></div>
          </div>
          <CFSection title="Operating activities" data={q.data.data.operating} />
          <CFSection title="Financing activities" data={q.data.data.financing} />
          <CFSection title="Cash transfers (between cash accounts)" data={q.data.data.transfers} />
        </>
      )}
    </div>
  );
}

function CFSection({ title, data }: { title: string; data: { inflow: number; outflow: number; net: number; lines: any[] } }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-slate-900">{title}</span>
        <span className="text-xs text-slate-500">
          In {data.inflow.toLocaleString()} · Out {data.outflow.toLocaleString()} · Net <strong>{data.net.toLocaleString()}</strong>
        </span>
      </div>
      {data.lines.length > 0 && (
        <table className="w-full text-sm text-left">
          <tbody className="divide-y divide-slate-100">
            {data.lines.map((l: any, idx: number) => (
              <tr key={idx}>
                <td className="px-3 py-2 font-mono text-xs">{l.entryNumber}</td>
                <td className="px-3 py-2 text-xs text-slate-500">{new Date(l.entryDate).toLocaleDateString()}</td>
                <td className="px-3 py-2">{l.description}</td>
                <td className={`px-3 py-2 text-right font-medium ${l.amount < 0 ? 'text-red-700' : 'text-emerald-700'}`}>{l.amount.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}