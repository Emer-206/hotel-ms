import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, CheckCircle2, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';

type Run = {
  id: string; runNumber: string; periodLabel: string; description: string | null;
  status: string; baseTotal: number; allowancesTotal: number; deductionsTotal: number;
  netTotal: number; itemCount: number; postedAt: string | null; createdAt: string;
};
type Line = { lineType: 'allowance' | 'deduction'; description: string; amount: number };
type Item = {
  id: string; employeeId: string; employeeNumber: string; firstName: string; lastName: string;
  position: string | null; baseSalary: number; allowancesTotal: number; deductionsTotal: number;
  netPay: number; paymentMethod: string; notes: string | null; lines: Line[];
};
type EmployeeOption = {
  id: string; employeeNumber: string; firstName: string; lastName: string;
  position: string | null; departmentName: string | null; status: string;
};

export function PayrollPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('payroll.manage');
  const qc = useQueryClient();
  const [showNew, setShowNew] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const runsQuery = useQuery({ queryKey: ['payroll-runs'], queryFn: () => apiFetch<{ data: Run[] }>('/api/payroll/runs') });
  const runs = runsQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Payroll</h1>
          <p className="text-sm text-slate-500 mt-1">Simple salary payments (no PAYE/NSSF). GL: Dr 5100 / Cr 1030 or 1005.</p>
        </div>
        {canManage && (
          <button onClick={() => setShowNew(true)} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">
            <Plus className="h-4 w-4" /> New Payroll Run
          </button>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Run #</th><th className="px-4 py-3">Period</th><th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Employees</th>
              <th className="px-4 py-3 text-right">Base</th>
              <th className="px-4 py-3 text-right">Allowances</th>
              <th className="px-4 py-3 text-right">Deductions</th>
              <th className="px-4 py-3 text-right">Net</th>
              <th className="px-4 py-3">Posted</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {runs.map((r) => (
              <tr key={r.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setSelectedId(r.id)}>
                <td className="px-4 py-2.5 font-mono text-xs">{r.runNumber}</td>
                <td className="px-4 py-2.5 font-medium">{r.periodLabel}</td>
                <td className="px-4 py-2.5">
                  <span className={`rounded-full px-2 py-0.5 text-xs capitalize ${r.status === 'posted' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{r.status}</span>
                </td>
                <td className="px-4 py-2.5 text-right">{r.itemCount}</td>
                <td className="px-4 py-2.5 text-right">{r.baseTotal.toLocaleString()}</td>
                <td className="px-4 py-2.5 text-right text-emerald-700">+{r.allowancesTotal.toLocaleString()}</td>
                <td className="px-4 py-2.5 text-right text-red-700">−{r.deductionsTotal.toLocaleString()}</td>
                <td className="px-4 py-2.5 text-right font-semibold">{r.netTotal.toLocaleString()}</td>
                <td className="px-4 py-2.5 text-xs text-slate-500">{r.postedAt ? new Date(r.postedAt).toLocaleDateString() : '—'}</td>
              </tr>
            ))}
            {runs.length === 0 && <tr><td colSpan={9} className="px-4 py-8 text-center text-sm text-slate-500">No payroll runs yet.</td></tr>}
          </tbody>
        </table>
      </div>

      {showNew && (
        <NewRunModal
          onClose={() => setShowNew(false)}
          onCreated={(id) => { setShowNew(false); qc.invalidateQueries({ queryKey: ['payroll-runs'] }); setSelectedId(id); }}
        />
      )}
      {selectedId && <RunDetailModal id={selectedId} canManage={canManage} onClose={() => setSelectedId(null)} />}
    </div>
  );
}

function NewRunModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [periodLabel, setPeriodLabel] = useState('');
  const [description, setDescription] = useState('');
  const mut = useMutation({
    mutationFn: () => apiFetch<{ data: { id: string } }>('/api/payroll/runs', {
      method: 'POST', body: JSON.stringify({ periodLabel, description: description.trim() || null })
    }),
    onSuccess: (res) => onCreated(res.data.id)
  });
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); mut.mutate(); }} className="w-full max-w-lg bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">New Payroll Run</h2>
          <button type="button" onClick={onClose} className="text-sm text-slate-500">Close</button>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Period label</label>
          <input required value={periodLabel} onChange={(e) => setPeriodLabel(e.target.value)} placeholder="e.g. December 2026" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Description (optional)</label>
          <input value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        {mut.isError && <div className="text-sm text-red-600">{(mut.error as Error).message}</div>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
          <button type="submit" disabled={mut.isPending} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">
            {mut.isPending ? 'Creating…' : 'Create Run'}
          </button>
        </div>
      </form>
    </div>
  );
}

function RunDetailModal({ id, canManage, onClose }: { id: string; canManage: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [showAddItem, setShowAddItem] = useState(false);

  const detailQuery = useQuery({
    queryKey: ['payroll-run', id],
    queryFn: () => apiFetch<{ run: Run; items: Item[] }>(`/api/payroll/runs/${id}`)
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['payroll-run', id] });
    qc.invalidateQueries({ queryKey: ['payroll-runs'] });
  };

  const deleteItemMut = useMutation({
    mutationFn: (itemId: string) => apiFetch(`/api/payroll/runs/${id}/items/${itemId}`, { method: 'DELETE' }),
    onSuccess: refresh
  });
  const deleteRunMut = useMutation({
    mutationFn: () => apiFetch(`/api/payroll/runs/${id}`, { method: 'DELETE' }),
    onSuccess: () => { refresh(); onClose(); }
  });
  const postMut = useMutation({
    mutationFn: () => apiFetch<{ data: { totalNet: number; entry: { entryNumber: string } } }>(`/api/payroll/runs/${id}/post`, { method: 'POST' }),
    onSuccess: () => {
      refresh();
      qc.invalidateQueries({ queryKey: ['acct-entries'] });
      qc.invalidateQueries({ queryKey: ['acct-trial'] });
    }
  });

  if (detailQuery.isLoading) return <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"><div className="bg-white rounded-2xl p-6 text-sm text-slate-500">Loading run…</div></div>;
  if (detailQuery.isError || !detailQuery.data) return <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"><div className="bg-white rounded-2xl p-6 text-sm text-red-600">Unable to load run.</div></div>;

  const { run, items } = detailQuery.data;
  const isDraft = run.status === 'draft';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-start justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-5xl bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-5 my-8">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{run.runNumber} — {run.periodLabel}</h2>
            <div className="text-xs text-slate-500 capitalize">
              Status: {run.status}{run.postedAt ? ` · posted ${new Date(run.postedAt).toLocaleString()}` : ''}
            </div>
          </div>
          <button onClick={onClose} className="text-sm text-slate-500">Close</button>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">Base</div><div className="text-sm font-semibold">{run.baseTotal.toLocaleString()}</div></div>
          <div className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">Allowances</div><div className="text-sm font-semibold text-emerald-700">+{run.allowancesTotal.toLocaleString()}</div></div>
          <div className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">Deductions</div><div className="text-sm font-semibold text-red-700">−{run.deductionsTotal.toLocaleString()}</div></div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><div className="text-xs text-slate-500">Net Pay</div><div className="text-sm font-semibold">{run.netTotal.toLocaleString()}</div></div>
        </div>

        <div className="flex flex-wrap gap-2">
          {isDraft && canManage && (
            <button onClick={() => setShowAddItem(true)} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 text-white text-sm px-3 py-2">
              <Plus className="h-4 w-4" /> Add Employee
            </button>
          )}
          {isDraft && canManage && (
            <button onClick={() => postMut.mutate()} disabled={postMut.isPending || items.length === 0} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 text-white text-sm px-3 py-2 disabled:opacity-60">
              <CheckCircle2 className="h-4 w-4" /> {postMut.isPending ? 'Posting…' : 'Approve & Post (pay salaries)'}
            </button>
          )}
          {isDraft && canManage && (
            <button onClick={() => { if (confirm('Delete this draft payroll run?')) deleteRunMut.mutate(); }} disabled={deleteRunMut.isPending} className="inline-flex items-center gap-2 rounded-lg border border-red-300 text-red-700 text-sm px-3 py-2">
              <Trash2 className="h-4 w-4" /> Delete Run
            </button>
          )}
        </div>

        {(postMut.isError || deleteItemMut.isError || deleteRunMut.isError) && (
          <div className="text-sm text-red-600">{((postMut.error || deleteItemMut.error || deleteRunMut.error) as Error).message}</div>
        )}
        {postMut.isSuccess && postMut.data && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            Posted to journal {postMut.data.data.entry.entryNumber}. Net total {postMut.data.data.totalNet.toLocaleString()} UGX.
          </div>
        )}

        <div>
          <h3 className="text-sm font-semibold text-slate-900 mb-2">Employees ({items.length})</h3>
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Employee</th>
                  <th className="px-3 py-2 text-right">Base</th>
                  <th className="px-3 py-2 text-right">Allowances</th>
                  <th className="px-3 py-2 text-right">Deductions</th>
                  <th className="px-3 py-2 text-right">Net</th>
                  <th className="px-3 py-2">Method</th>
                  <th className="px-3 py-2">Details</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((it) => (
                  <tr key={it.id}>
                    <td className="px-3 py-2">
                      <div className="font-medium">{it.firstName} {it.lastName}</div>
                      <div className="text-xs text-slate-500">{it.employeeNumber}{it.position ? ` · ${it.position}` : ''}</div>
                    </td>
                    <td className="px-3 py-2 text-right">{it.baseSalary.toLocaleString()}</td>
                    <td className="px-3 py-2 text-right text-emerald-700">{it.allowancesTotal > 0 ? `+${it.allowancesTotal.toLocaleString()}` : '—'}</td>
                    <td className="px-3 py-2 text-right text-red-700">{it.deductionsTotal > 0 ? `−${it.deductionsTotal.toLocaleString()}` : '—'}</td>
                    <td className="px-3 py-2 text-right font-semibold">{it.netPay.toLocaleString()}</td>
                    <td className="px-3 py-2 text-xs capitalize">{it.paymentMethod.replace(/_/g, ' ')}</td>
                    <td className="px-3 py-2 text-xs text-slate-500">
                      {it.lines.length > 0 ? it.lines.map((l, i) => (
                        <div key={i}>{l.lineType === 'allowance' ? '+' : '−'}{l.amount.toLocaleString()} {l.description}</div>
                      )) : '—'}
                      {it.notes ? <div className="mt-1 italic">{it.notes}</div> : null}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {isDraft && canManage && (
                        <button onClick={() => deleteItemMut.mutate(it.id)} disabled={deleteItemMut.isPending} className="text-xs text-red-600 inline-flex items-center gap-1">
                          <X className="h-3 w-3" /> Remove
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {items.length === 0 && <tr><td colSpan={8} className="px-4 py-6 text-center text-sm text-slate-500">No employees added yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {showAddItem && (
        <AddItemModal
          runId={id}
          existingEmployeeIds={items.map((i) => i.employeeId)}
          onClose={() => setShowAddItem(false)}
          onSaved={() => { setShowAddItem(false); refresh(); }}
        />
      )}
    </div>
  );
}

function AddItemModal({ runId, existingEmployeeIds, onClose, onSaved }: { runId: string; existingEmployeeIds: string[]; onClose: () => void; onSaved: () => void }) {
  const [employeeId, setEmployeeId] = useState('');
  const [baseSalary, setBaseSalary] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'bank' | 'cash_office'>('bank');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<{ lineType: 'allowance' | 'deduction'; description: string; amount: string }[]>([]);

  const empQuery = useQuery({ queryKey: ['payroll-employees'], queryFn: () => apiFetch<{ data: EmployeeOption[] }>('/api/payroll/employees') });
  const employees = (empQuery.data?.data ?? []).filter((e) => !existingEmployeeIds.includes(e.id));

  const mut = useMutation({
    mutationFn: () => apiFetch(`/api/payroll/runs/${runId}/items`, {
      method: 'POST',
      body: JSON.stringify({
        employeeId,
        baseSalary: Number(baseSalary) || 0,
        paymentMethod,
        notes: notes.trim() || null,
        lines: lines.filter((l) => l.description.trim() && Number(l.amount) > 0).map((l) => ({
          lineType: l.lineType, description: l.description.trim(), amount: Number(l.amount) || 0
        }))
      })
    }),
    onSuccess: onSaved
  });

  const allowancesTotal = lines.filter((l) => l.lineType === 'allowance').reduce((s, l) => s + (Number(l.amount) || 0), 0);
  const deductionsTotal = lines.filter((l) => l.lineType === 'deduction').reduce((s, l) => s + (Number(l.amount) || 0), 0);
  const netPay = (Number(baseSalary) || 0) + allowancesTotal - deductionsTotal;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!employeeId) return;
    mut.mutate();
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-start justify-center p-4 overflow-y-auto">
      <form onSubmit={submit} className="w-full max-w-2xl bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-4 my-8">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Add Employee to Run</h2>
          <button type="button" onClick={onClose} className="text-sm text-slate-500">Close</button>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Employee</label>
          <select required value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
            <option value="">Select employee…</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.firstName} {e.lastName} — {e.employeeNumber}{e.position ? ` (${e.position})` : ''}
              </option>
            ))}
          </select>
          {employees.length === 0 && <div className="text-xs text-slate-500 mt-1">No more employees available.</div>}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Base salary (UGX)</label>
            <input required type="number" min="0" step="100" value={baseSalary} onChange={(e) => setBaseSalary(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Payment method</label>
            <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as any)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="bank">Bank (1030)</option>
              <option value="cash_office">Office cash (1005)</option>
            </select>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-xs font-medium text-slate-600">Allowances / Deductions (optional)</div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setLines((p) => [...p, { lineType: 'allowance', description: '', amount: '' }])} className="text-xs text-teal-700">+ Allowance</button>
              <button type="button" onClick={() => setLines((p) => [...p, { lineType: 'deduction', description: '', amount: '' }])} className="text-xs text-red-700">+ Deduction</button>
            </div>
          </div>
          {lines.map((l, idx) => (
            <div key={idx} className="grid gap-2 sm:grid-cols-[1fr_2fr_1fr_auto] items-end">
              <select value={l.lineType} onChange={(e) => setLines((p) => p.map((x, i) => i === idx ? { ...x, lineType: e.target.value as any } : x))} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs bg-white">
                <option value="allowance">Allowance</option>
                <option value="deduction">Deduction</option>
              </select>
              <input value={l.description} onChange={(e) => setLines((p) => p.map((x, i) => i === idx ? { ...x, description: e.target.value } : x))} placeholder="Description (e.g. Overtime)" className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs" />
              <input type="number" min="0" step="100" value={l.amount} onChange={(e) => setLines((p) => p.map((x, i) => i === idx ? { ...x, amount: e.target.value } : x))} placeholder="Amount" className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs" />
              <button type="button" onClick={() => setLines((p) => p.filter((_, i) => i !== idx))} className="text-slate-400 hover:text-red-600"><X className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Notes (optional)</label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>

        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 flex items-center justify-between text-sm">
          <span className="text-slate-600">Net pay: <span className="font-semibold text-slate-900">{netPay.toLocaleString()} UGX</span></span>
          <span className="text-xs text-slate-500">Base {Number(baseSalary || 0).toLocaleString()} + A {allowancesTotal.toLocaleString()} − D {deductionsTotal.toLocaleString()}</span>
        </div>

        {mut.isError && <div className="text-sm text-red-600">{(mut.error as Error).message}</div>}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
          <button type="submit" disabled={mut.isPending || !employeeId || netPay < 0} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2 disabled:opacity-60">
            {mut.isPending ? 'Saving…' : 'Add to Run'}
          </button>
        </div>
      </form>
    </div>
  );
}