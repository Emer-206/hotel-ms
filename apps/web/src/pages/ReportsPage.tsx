import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

const TABS = [
  { key: 'sales', label: 'Sales', financial: false },
  { key: 'financial', label: 'Income Statement & Trial Balance', financial: true },
  { key: 'stock', label: 'Stock Valuation', financial: false },
  { key: 'till', label: 'Till / Cash', financial: false },
  { key: 'occupancy', label: 'Occupancy & Rooms', financial: false },
  { key: 'payroll', label: 'Payroll', financial: false },
  { key: 'events', label: 'Events', financial: false },
  { key: 'ar-ap', label: 'AR / AP & Cash', financial: true }
] as const;

type TabKey = typeof TABS[number]['key'];

function exportTablesToCsv(filename: string) {
  const area = document.getElementById('report-print-area');
  if (!area) return;
  const rows: string[][] = [];
  area.querySelectorAll('table').forEach((t, idx) => {
    rows.push([`Table ${idx + 1}`]);
    t.querySelectorAll('tr').forEach((tr) => {
      const cells = Array.from(tr.querySelectorAll('th,td')).map((td) => `"${(td.textContent || '').replace(/"/g, '""').trim()}"`);
      rows.push(cells);
    });
    rows.push([]);
  });
  const csv = rows.map((r) => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

export function ReportsPage() {
  const { hasPermission } = useAuth();
  const canFinancial = hasPermission('reports.financial');
  const [tab, setTab] = useState<TabKey>('sales');
  const today = new Date().toISOString().slice(0, 10);
  const thirtyAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const [from, setFrom] = useState(thirtyAgo);
  const [to, setTo] = useState(today);

  const visibleTabs = TABS.filter((t) => !t.financial || canFinancial);
  const qs = `?from=${encodeURIComponent(from + 'T00:00:00.000Z')}&to=${encodeURIComponent(to + 'T23:59:59.999Z')}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Reports</h1>
          <p className="text-sm text-slate-500 mt-1">Operational and financial reporting from live data.</p>
        </div>
        <div className="flex gap-2 no-print">
          <button onClick={() => exportTablesToCsv(`report-${tab}.csv`)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">Export Excel (CSV)</button>
          <button onClick={() => window.print()} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">Export PDF (Print)</button>
        </div>
      </div>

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

      <div className="flex flex-wrap gap-2 border-b border-slate-200">
        {visibleTabs.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} className={`px-3 py-2 text-sm border-b-2 -mb-px ${tab === t.key ? 'border-slate-900 text-slate-900 font-medium' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
            {t.label}
          </button>
        ))}
      </div>

      
      <div id="report-print-area" className="space-y-4">
      {tab === 'sales' && <SalesReport qs={qs} />}
      {tab === 'financial' && canFinancial && <FinancialReport qs={qs} />}
      {tab === 'stock' && <StockReport />}
      {tab === 'till' && <TillReport qs={qs} />}
      {tab === 'occupancy' && <OccupancyReport qs={qs} />}
      {tab === 'payroll' && <PayrollReport qs={qs} />}
      {tab === 'events' && <EventsReport qs={qs} />}
      {tab === 'ar-ap' && canFinancial && <ArApReport />}
      </div>
    </div>
  );
}

function SalesReport({ qs }: { qs: string }) {
  const q = useQuery({ queryKey: ['report-sales', qs], queryFn: () => apiFetch<any>(`/api/reports/sales${qs}`) });
  if (q.isLoading) return <div className="text-sm text-slate-500">Loading…</div>;
  if (q.isError || !q.data) return <div className="text-sm text-red-600">Unable to load sales report.</div>;
  const d = q.data.data;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <Metric label="Orders served" value={String(d.summary.orders)} />
        <Metric label="Revenue" value={`${d.summary.revenue.toLocaleString()} UGX`} />
        <Metric label="COGS" value={`${d.summary.cogs.toLocaleString()} UGX`} />
        <Metric label="Gross profit" value={`${d.summary.grossProfit.toLocaleString()} UGX`} />
        <Metric label="Paid" value={`${d.summary.paid.toLocaleString()} UGX`} />
        <Metric label="Balance due" value={`${d.summary.balanceDue.toLocaleString()} UGX`} />
        <Metric label="Avg ticket" value={`${Math.round(d.summary.avgTicket).toLocaleString()} UGX`} />
      </div>
      <Section title="Daily sales">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2 text-right">Orders</th><th className="px-3 py-2 text-right">Revenue</th><th className="px-3 py-2 text-right">COGS</th><th className="px-3 py-2 text-right">Paid</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {d.byDay.map((r: any) => (
              <tr key={r.date}>
                <td className="px-3 py-2">{r.date}</td>
                <td className="px-3 py-2 text-right">{r.orders}</td>
                <td className="px-3 py-2 text-right">{r.revenue.toLocaleString()}</td>
                <td className="px-3 py-2 text-right">{r.cogs.toLocaleString()}</td>
                <td className="px-3 py-2 text-right">{r.paid.toLocaleString()}</td>
              </tr>
            ))}
            {d.byDay.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-500">No sales in range.</td></tr>}
          </tbody>
        </table>
      </Section>
      <div className="grid gap-4 md:grid-cols-2">
        <Section title="By order type">
          <div className="p-4 space-y-1 text-sm">
            {d.byOrderType.map((t: any) => (
              <div key={t.orderType} className="flex justify-between"><span className="capitalize">{t.orderType.replace(/_/g, ' ')}</span><span>{t.orders} orders · {t.revenue.toLocaleString()}</span></div>
            ))}
            {d.byOrderType.length === 0 && <div className="text-slate-500">No data.</div>}
          </div>
        </Section>
        <Section title="Payments by method">
          <div className="p-4 space-y-1 text-sm">
            {d.paymentsByMethod.map((m: any) => (
              <div key={m.method} className="flex justify-between"><span className="capitalize">{m.method}</span><span>{m.count} × · {m.amount.toLocaleString()}</span></div>
            ))}
            {d.paymentsByMethod.length === 0 && <div className="text-slate-500">No payments.</div>}
          </div>
        </Section>
      </div>
      <Section title="Top items by revenue">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Item</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2 text-right">Revenue</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {d.topItems.map((i: any, idx: number) => (
              <tr key={idx}><td className="px-3 py-2">{i.name}</td><td className="px-3 py-2 text-right">{i.qty}</td><td className="px-3 py-2 text-right">{i.revenue.toLocaleString()}</td></tr>
            ))}
            {d.topItems.length === 0 && <tr><td colSpan={3} className="px-3 py-4 text-center text-slate-500">No items.</td></tr>}
          </tbody>
        </table>
      </Section>
    </div>
  );
}

function FinancialReport({ qs }: { qs: string }) {
  const q = useQuery({ queryKey: ['report-financial', qs], queryFn: () => apiFetch<any>(`/api/reports/financial${qs}`) });
  if (q.isLoading) return <div className="text-sm text-slate-500">Loading…</div>;
  if (q.isError || !q.data) return <div className="text-sm text-red-600">Unable to load financial report.</div>;
  const d = q.data.data;
  const inc = d.incomeStatement;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Metric label="Total Revenue" value={`${inc.totalRevenue.toLocaleString()} UGX`} />
        <Metric label="Total Expenses" value={`${inc.totalExpenses.toLocaleString()} UGX`} />
        <Metric label="Net Profit" value={`${inc.netProfit.toLocaleString()} UGX`} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Section title="Revenue accounts">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Code</th><th className="px-3 py-2">Account</th><th className="px-3 py-2 text-right">Amount</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {inc.revenue.map((r: any) => <tr key={r.code}><td className="px-3 py-2 font-mono text-xs">{r.code}</td><td className="px-3 py-2">{r.name}</td><td className="px-3 py-2 text-right">{r.amount.toLocaleString()}</td></tr>)}
              {inc.revenue.length === 0 && <tr><td colSpan={3} className="px-3 py-4 text-center text-slate-500">No revenue.</td></tr>}
            </tbody>
          </table>
        </Section>
        <Section title="Expense accounts">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Code</th><th className="px-3 py-2">Account</th><th className="px-3 py-2 text-right">Amount</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {inc.expenses.map((r: any) => <tr key={r.code}><td className="px-3 py-2 font-mono text-xs">{r.code}</td><td className="px-3 py-2">{r.name}</td><td className="px-3 py-2 text-right">{r.amount.toLocaleString()}</td></tr>)}
              {inc.expenses.length === 0 && <tr><td colSpan={3} className="px-3 py-4 text-center text-slate-500">No expenses.</td></tr>}
            </tbody>
          </table>
        </Section>
      </div>
      <Section title={`Trial Balance (Dr ${d.trialBalance.totals.debit.toLocaleString()} · Cr ${d.trialBalance.totals.credit.toLocaleString()} · Diff ${d.trialBalance.totals.difference.toLocaleString()})`}>
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Code</th><th className="px-3 py-2">Account</th><th className="px-3 py-2 text-right">Debit</th><th className="px-3 py-2 text-right">Credit</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {d.trialBalance.accounts.map((a: any) => (
              <tr key={a.accountId}><td className="px-3 py-2 font-mono text-xs">{a.code}</td><td className="px-3 py-2">{a.name}</td><td className="px-3 py-2 text-right">{a.debit.toLocaleString()}</td><td className="px-3 py-2 text-right">{a.credit.toLocaleString()}</td></tr>
            ))}
            {d.trialBalance.accounts.length === 0 && <tr><td colSpan={4} className="px-3 py-4 text-center text-slate-500">No posted entries in range.</td></tr>}
          </tbody>
        </table>
      </Section>
    </div>
  );
}

function StockReport() {
  const q = useQuery({ queryKey: ['report-stock'], queryFn: () => apiFetch<any>('/api/reports/stock') });
  if (q.isLoading) return <div className="text-sm text-slate-500">Loading…</div>;
  if (q.isError || !q.data) return <div className="text-sm text-red-600">Unable to load stock report.</div>;
  const d = q.data.data;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Metric label="Total stock valuation" value={`${d.totalValue.toLocaleString()} UGX`} />
        <Metric label="Low stock items" value={String(d.lowStock.length)} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Section title="By location">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Location</th><th className="px-3 py-2 text-right">Products</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2 text-right">Value</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {d.byLocation.map((l: any) => <tr key={l.locationId}><td className="px-3 py-2">{l.locationName}</td><td className="px-3 py-2 text-right">{l.products}</td><td className="px-3 py-2 text-right">{l.qty}</td><td className="px-3 py-2 text-right">{l.value.toLocaleString()}</td></tr>)}
            </tbody>
          </table>
        </Section>
        <Section title="Low stock alerts">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Product</th><th className="px-3 py-2">Location</th><th className="px-3 py-2 text-right">Qty / Min</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {d.lowStock.map((i: any, idx: number) => <tr key={idx}><td className="px-3 py-2">{i.productName}</td><td className="px-3 py-2 text-slate-600">{i.locationName}</td><td className="px-3 py-2 text-right text-amber-700">{i.quantity} / {i.minStockLevel}</td></tr>)}
              {d.lowStock.length === 0 && <tr><td colSpan={3} className="px-3 py-4 text-center text-slate-500">All stock above minimum.</td></tr>}
            </tbody>
          </table>
        </Section>
      </div>
      <Section title="Top value products">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Product</th><th className="px-3 py-2">Location</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2 text-right">Value</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {d.topValueProducts.map((p: any, idx: number) => <tr key={idx}><td className="px-3 py-2">{p.productName}</td><td className="px-3 py-2 text-slate-600">{p.locationName}</td><td className="px-3 py-2 text-right">{p.quantity}</td><td className="px-3 py-2 text-right">{p.value.toLocaleString()}</td></tr>)}
          </tbody>
        </table>
      </Section>
    </div>
  );
}

function TillReport({ qs }: { qs: string }) {
  const q = useQuery({ queryKey: ['report-till', qs], queryFn: () => apiFetch<any>(`/api/reports/till${qs}`) });
  if (q.isLoading) return <div className="text-sm text-slate-500">Loading…</div>;
  if (q.isError || !q.data) return <div className="text-sm text-red-600">Unable to load till report.</div>;
  const d = q.data.data;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Metric label="Sessions" value={String(d.totals.sessions)} />
        <Metric label="Closed sessions" value={String(d.totals.closed)} />
        <Metric label="Total variance" value={`${d.totals.totalVariance.toLocaleString()} UGX`} />
      </div>
      <Section title="Sessions">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Till</th><th className="px-3 py-2">Cashier</th><th className="px-3 py-2">Status</th><th className="px-3 py-2 text-right">Float</th><th className="px-3 py-2 text-right">Expected</th><th className="px-3 py-2 text-right">Counted</th><th className="px-3 py-2 text-right">Variance</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {d.sessions.map((s: any) => (
              <tr key={s.id}>
                <td className="px-3 py-2 font-mono text-xs">{s.tillNumber}</td>
                <td className="px-3 py-2 text-xs">{s.cashierEmail ?? '—'}</td>
                <td className="px-3 py-2 capitalize">{s.status}</td>
                <td className="px-3 py-2 text-right">{s.openingFloat.toLocaleString()}</td>
                <td className="px-3 py-2 text-right">{s.expectedClosing != null ? s.expectedClosing.toLocaleString() : '—'}</td>
                <td className="px-3 py-2 text-right">{s.countedClosing != null ? s.countedClosing.toLocaleString() : '—'}</td>
                <td className="px-3 py-2 text-right">{s.variance != null ? s.variance.toLocaleString() : '—'}</td>
              </tr>
            ))}
            {d.sessions.length === 0 && <tr><td colSpan={7} className="px-3 py-4 text-center text-slate-500">No till sessions in range.</td></tr>}
          </tbody>
        </table>
      </Section>
      <Section title="Transactions by type">
        <div className="p-4 space-y-1 text-sm">
          {d.transactionsByType.map((t: any, i: number) => (
            <div key={i} className="flex justify-between"><span className="capitalize">{t.type.replace(/_/g, ' ')} ({t.direction})</span><span>{t.count} × · {t.amount.toLocaleString()}</span></div>
          ))}
          {d.transactionsByType.length === 0 && <div className="text-slate-500">No transactions.</div>}
        </div>
      </Section>
    </div>
  );
}

function OccupancyReport({ qs }: { qs: string }) {
  const q = useQuery({ queryKey: ['report-occupancy', qs], queryFn: () => apiFetch<any>(`/api/reports/occupancy${qs}`) });
  if (q.isLoading) return <div className="text-sm text-slate-500">Loading…</div>;
  if (q.isError || !q.data) return <div className="text-sm text-red-600">Unable to load occupancy report.</div>;
  const d = q.data.data;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Metric label="Check-ins in range" value={String(d.checkins)} />
        <Metric label="Check-outs in range" value={String(d.checkouts)} />
        <Metric label="Rooms status" value={Object.entries(d.roomCounts).map(([k, v]) => `${k}: ${v}`).join(' · ') || '—'} />
      </div>
      <Section title="Reservations by status">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Status</th><th className="px-3 py-2 text-right">Count</th><th className="px-3 py-2 text-right">Room Total</th><th className="px-3 py-2 text-right">Charges</th><th className="px-3 py-2 text-right">Balance</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {d.reservationsByStatus.map((r: any) => (
              <tr key={r.status}><td className="px-3 py-2 capitalize">{r.status.replace(/_/g, ' ')}</td><td className="px-3 py-2 text-right">{r.count}</td><td className="px-3 py-2 text-right">{r.roomTotal.toLocaleString()}</td><td className="px-3 py-2 text-right">{r.chargesTotal.toLocaleString()}</td><td className="px-3 py-2 text-right">{r.balanceDue.toLocaleString()}</td></tr>
            ))}
            {d.reservationsByStatus.length === 0 && <tr><td colSpan={5} className="px-3 py-4 text-center text-slate-500">No reservations in range.</td></tr>}
          </tbody>
        </table>
      </Section>
    </div>
  );
}

function PayrollReport({ qs }: { qs: string }) {
  const q = useQuery({ queryKey: ['report-payroll', qs], queryFn: () => apiFetch<any>(`/api/reports/payroll${qs}`) });
  if (q.isLoading) return <div className="text-sm text-slate-500">Loading…</div>;
  if (q.isError || !q.data) return <div className="text-sm text-red-600">Unable to load payroll report.</div>;
  const d = q.data.data;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <Metric label="Posted runs" value={String(d.totals.postedCount)} />
        <Metric label="Base total" value={`${d.totals.baseTotal.toLocaleString()} UGX`} />
        <Metric label="Allowances" value={`${d.totals.allowancesTotal.toLocaleString()} UGX`} />
        <Metric label="Net paid" value={`${d.totals.netTotal.toLocaleString()} UGX`} />
      </div>
      <Section title="Payroll runs">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Run #</th><th className="px-3 py-2">Period</th><th className="px-3 py-2">Status</th><th className="px-3 py-2 text-right">Base</th><th className="px-3 py-2 text-right">Allowances</th><th className="px-3 py-2 text-right">Deductions</th><th className="px-3 py-2 text-right">Net</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {d.runs.map((r: any) => (
              <tr key={r.id}><td className="px-3 py-2 font-mono text-xs">{r.runNumber}</td><td className="px-3 py-2">{r.periodLabel}</td><td className="px-3 py-2 capitalize">{r.status}</td><td className="px-3 py-2 text-right">{r.baseTotal.toLocaleString()}</td><td className="px-3 py-2 text-right">{r.allowancesTotal.toLocaleString()}</td><td className="px-3 py-2 text-right">{r.deductionsTotal.toLocaleString()}</td><td className="px-3 py-2 text-right">{r.netTotal.toLocaleString()}</td></tr>
            ))}
            {d.runs.length === 0 && <tr><td colSpan={7} className="px-3 py-4 text-center text-slate-500">No runs in range.</td></tr>}
          </tbody>
        </table>
      </Section>
    </div>
  );
}

function EventsReport({ qs }: { qs: string }) {
  const q = useQuery({ queryKey: ['report-events', qs], queryFn: () => apiFetch<any>(`/api/reports/events${qs}`) });
  if (q.isLoading) return <div className="text-sm text-slate-500">Loading…</div>;
  if (q.isError || !q.data) return <div className="text-sm text-red-600">Unable to load events report.</div>;
  const d = q.data.data;
  return (
    <div className="space-y-4">
      <Metric label="Event bookings in range" value={String(d.totalBookings)} />
      <Section title="By status">
        <div className="p-4 space-y-1 text-sm">
          {Object.entries(d.byStatus).map(([status, v]: any) => (
            <div key={status} className="flex justify-between"><span className="capitalize">{status}</span><span>{v.count} · quoted {v.quoted.toLocaleString()} · paid {v.paid.toLocaleString()} · balance {v.balance.toLocaleString()} · expenses {v.expenses.toLocaleString()}</span></div>
          ))}
        </div>
      </Section>
      <Section title="By event type">
        <div className="p-4 space-y-1 text-sm">
          {Object.entries(d.byType).map(([type, v]: any) => (
            <div key={type} className="flex justify-between"><span className="capitalize">{type}</span><span>{v.count} · quoted {v.quoted.toLocaleString()}</span></div>
          ))}
        </div>
      </Section>
    </div>
  );
}

function ArApReport() {
  const q = useQuery({ queryKey: ['report-ara'], queryFn: () => apiFetch<any>('/api/reports/ar-ap') });
  if (q.isLoading) return <div className="text-sm text-slate-500">Loading…</div>;
  if (q.isError || !q.data) return <div className="text-sm text-red-600">Unable to load AR/AP report.</div>;
  const d = q.data.data;
  return (
    <div className="space-y-4">
      <Section title="Ledger balances (all time)">
        <div className="p-4 grid gap-3 sm:grid-cols-3">
          <Metric label="1100 Accounts Receivable" value={`${d.ledgerBalances['1100'].toLocaleString()} UGX`} />
          <Metric label="2100 Customer Deposits" value={`${d.ledgerBalances['2100'].toLocaleString()} UGX`} />
          <Metric label="2000 Accounts Payable" value={`${d.ledgerBalances['2000'].toLocaleString()} UGX`} />
          <Metric label="1000 Cash at Hand" value={`${d.ledgerBalances['1000'].toLocaleString()} UGX`} />
          <Metric label="1005 Cash – Office" value={`${d.ledgerBalances['1005'].toLocaleString()} UGX`} />
          <Metric label="1030 Bank – Main" value={`${d.ledgerBalances['1030'].toLocaleString()} UGX`} />
        </div>
      </Section>
      <Section title="Operational unpaid balances">
        <div className="p-4 grid gap-3 sm:grid-cols-3">
          <Metric label="Orders unpaid" value={`${d.operationalUnpaid.orders.balance.toLocaleString()} UGX`} sub={`${d.operationalUnpaid.orders.count} order(s)`} />
          <Metric label="Reservations unpaid" value={`${d.operationalUnpaid.reservations.balance.toLocaleString()} UGX`} sub={`${d.operationalUnpaid.reservations.count} reservation(s)`} />
          <Metric label="Events unpaid" value={`${d.operationalUnpaid.events.balance.toLocaleString()} UGX`} sub={`${d.operationalUnpaid.events.count} booking(s)`} />
        </div>
      </Section>
    </div>
  );
}

function Metric({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="text-xs text-slate-500 uppercase tracking-wide">{label}</div>
      <div className="mt-1 text-lg font-semibold text-slate-900">{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 text-sm font-semibold text-slate-900">{title}</div>
      <div className="overflow-x-auto">{children}</div>
    </div>
  );
}