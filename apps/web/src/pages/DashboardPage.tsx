import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../lib/api';

type Dash = {
  today: { ordersServed: number; orderRevenue: number; paymentsTotal: number; paymentsByMethod: { method: string; amount: number }[] };
  operations: {
    openOrders: number; servedUnpaid: { count: number; balance: number };
    rooms: Record<string, number>; activeReservations: number; bookedReservations: number;
    openTillSessions: number; upcomingEvents: { count: number; quoted: number };
  };
  alerts: { lowStockCount: number; pendingApprovals: number; pendingHandovers: number };
};

export function DashboardPage() {
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => apiFetch<{ data: Dash }>('/api/reports/dashboard'), refetchInterval: 15000 });

  if (q.isLoading) return <div className="text-sm text-slate-500">Loading dashboard…</div>;
  if (q.isError || !q.data) return <div className="text-sm text-red-600">Unable to load dashboard.</div>;
  const d = q.data.data;
  const roomTotal = Object.values(d.operations.rooms).reduce((s, v) => s + v, 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Overview</h1>
          <p className="text-sm text-slate-500 mt-1">Live operational snapshot across all modules.</p>
        </div>
        <button onClick={() => navigate('/reports')} className="rounded-lg bg-slate-900 text-white text-sm px-4 py-2">Open Reports</button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card title="Today's Revenue" value={`${d.today.orderRevenue.toLocaleString()} UGX`} sub={`${d.today.ordersServed} order(s) served`} accent="emerald" />
        <Card title="Today's Payments" value={`${d.today.paymentsTotal.toLocaleString()} UGX`} sub={d.today.paymentsByMethod.map((m) => `${m.method}: ${m.amount.toLocaleString()}`).join(' · ') || 'No payments today'} accent="blue" />
        <Card title="Open Orders" value={String(d.operations.openOrders)} sub="In kitchen / preparing / ready" accent="amber" />
        <Card title="Served — Unpaid" value={`${d.operations.servedUnpaid.balance.toLocaleString()} UGX`} sub={`${d.operations.servedUnpaid.count} order(s) with balance`} accent="red" />
        <Card title="Rooms" value={`${d.operations.rooms.available ?? 0} / ${roomTotal} available`} sub={`Occupied: ${d.operations.rooms.occupied ?? 0} · Maintenance: ${d.operations.rooms.maintenance ?? 0}`} accent="slate" />
        <Card title="Reservations" value={`${d.operations.activeReservations} in-house`} sub={`${d.operations.bookedReservations} upcoming booked`} accent="emerald" />
        <Card title="Open Tills" value={String(d.operations.openTillSessions)} sub="Cashier sessions open" accent="blue" />
        <Card title="Upcoming Events" value={String(d.operations.upcomingEvents.count)} sub={`${d.operations.upcomingEvents.quoted.toLocaleString()} UGX quoted`} accent="slate" />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Needs Attention</h2>
        <div className="flex flex-wrap gap-3">
          <AlertChip label="Low stock products" count={d.alerts.lowStockCount} to="/inventory/stock" navigate={navigate} />
          <AlertChip label="Pending approvals" count={d.alerts.pendingApprovals} to="/accounting" navigate={navigate} />
          <AlertChip label="Pending cash handovers" count={d.alerts.pendingHandovers} to="/till" navigate={navigate} />
          <AlertChip label="Served unpaid orders" count={d.operations.servedUnpaid.count} to="/pos" navigate={navigate} />
        </div>
      </div>
    </div>
  );
}

function Card({ title, value, sub, accent }: { title: string; value: string; sub: string; accent: string }) {
  const accentMap: Record<string, string> = {
    emerald: 'border-emerald-200 bg-emerald-50/40',
    blue: 'border-blue-200 bg-blue-50/40',
    amber: 'border-amber-200 bg-amber-50/40',
    red: 'border-red-200 bg-red-50/40',
    slate: 'border-slate-200 bg-white'
  };
  return (
    <div className={`rounded-xl border p-4 ${accentMap[accent] ?? accentMap.slate}`}>
      <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">{title}</div>
      <div className="mt-2 text-xl font-semibold text-slate-900">{value}</div>
      <div className="text-xs text-slate-500 mt-1">{sub}</div>
    </div>
  );
}

function AlertChip({ label, count, to, navigate }: { label: string; count: number; to: string; navigate: (p: string) => void }) {
  return (
    <button onClick={() => navigate(to)} className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm border ${count > 0 ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-slate-200 bg-slate-50 text-slate-500'}`}>
      <span>{label}</span>
      <span className="font-semibold">{count}</span>
    </button>
  );
}