import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Minus, ShoppingCart, X, UtensilsCrossed } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { printHtml, beep } from '../../lib/print';

type Table = { id: string; code: string; name: string; area: string | null; capacity: number; status: string; isActive: boolean };
type MenuCategory = { id: string; name: string; sortOrder: number; isActive: boolean };
type MenuItem = { id: string; categoryId: string | null; categoryName: string | null; productId: string; name: string; description: string | null; sellingPrice: number; isAvailable: boolean };
type OrderSummary = { id: string; orderNumber: string; orderType: string; tableId: string | null; tableName: string | null; guestName: string | null; status: string; total: number; cogsAmount: number; paidAmount: number; balanceDue: number; paymentStatus: string; createdAt: string; servedAt: string | null };
type OrderDetail = {
  order: OrderSummary & { notes: string | null; subtotal: number; discountTotal: number };
  items: { id: string; productId: string; menuItemId: string | null; nameSnapshot: string; quantity: number; unitPrice: number; lineTotal: number; notes: string | null }[];
  history: { id: string; fromStatus: string | null; toStatus: string; notes: string | null; createdAt: string }[];
  payments: { id: string; method: string; amount: number; status: string; reference: string | null; paidAt: string }[];
};

type CartLine = { menuItem: MenuItem; quantity: number; notes: string };

export function PosPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canServe = hasPermission('pos.order.serve');
  const canPay = hasPermission('pos.payment.record');
  const canManage = hasPermission('pos.order.manage');

  const [view, setView] = useState<'new' | 'orders'>('new');
  const [openOrderId, setOpenOrderId] = useState<string | null>(null);

  const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'bar' | 'room_service'>('dine_in');
  const [tableId, setTableId] = useState('');
  const [guestName, setGuestName] = useState('');
  const [notes, setNotes] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [categoryFilter, setCategoryFilter] = useState('');

  const tablesQuery = useQuery({ queryKey: ['pos-tables'], queryFn: () => apiFetch<{ data: Table[] }>('/api/pos/tables') });
  const categoriesQuery = useQuery({ queryKey: ['pos-menu-categories'], queryFn: () => apiFetch<{ data: MenuCategory[] }>('/api/pos/menu-categories') });
  const itemsQuery = useQuery({ queryKey: ['pos-menu-items'], queryFn: () => apiFetch<{ data: MenuItem[] }>('/api/pos/menu-items') });
  const ordersQuery = useQuery({ queryKey: ['pos-orders'], queryFn: () => apiFetch<{ data: OrderSummary[] }>('/api/pos/orders?limit=100') });

  const tables = tablesQuery.data?.data ?? [];
  const categories = categoriesQuery.data?.data ?? [];
  const items = itemsQuery.data?.data ?? [];
  const orders = ordersQuery.data?.data ?? [];

  const filteredItems = useMemo(() => items.filter((i) => i.isAvailable && (!categoryFilter || i.categoryId === categoryFilter)), [items, categoryFilter]);
  const cartTotal = cart.reduce((s, l) => s + l.menuItem.sellingPrice * l.quantity, 0);

  function addToCart(item: MenuItem) {
    setCart((prev) => {
      const existing = prev.find((l) => l.menuItem.id === item.id);
      if (existing) return prev.map((l) => l.menuItem.id === item.id ? { ...l, quantity: l.quantity + 1 } : l);
      return [...prev, { menuItem: item, quantity: 1, notes: '' }];
    });
  }

  function updateQty(menuItemId: string, qty: number) {
    if (qty <= 0) { setCart((prev) => prev.filter((l) => l.menuItem.id !== menuItemId)); return; }
    setCart((prev) => prev.map((l) => l.menuItem.id === menuItemId ? { ...l, quantity: qty } : l));
  }

  const createOrderMut = useMutation({
    mutationFn: (payload: any) => apiFetch<{ data: OrderSummary }>('/api/pos/orders', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: (res) => {
      setCart([]); setOrderType('dine_in'); setTableId(''); setGuestName(''); setNotes('');
      queryClient.invalidateQueries({ queryKey: ['pos-orders'] });
      setOpenOrderId(res.data.id);
    }
  });

  function submitOrder(e: FormEvent) {
    e.preventDefault();
    if (cart.length === 0) return;
    createOrderMut.mutate({
      orderType,
      tableId: orderType === 'dine_in' && tableId ? tableId : null,
      guestName: guestName.trim() || null,
      notes: notes.trim() || null,
      items: cart.map((l) => ({ menuItemId: l.menuItem.id, productId: l.menuItem.productId, quantity: l.quantity, unitPrice: l.menuItem.sellingPrice, notes: l.notes.trim() || null }))
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">POS — Order Terminal</h1>
          <p className="text-sm text-slate-500 mt-1">Take orders, send to kitchen, serve and record payment.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setView('new')} className={`rounded-lg px-3 py-2 text-sm inline-flex items-center gap-1 ${view === 'new' ? 'bg-slate-900 text-white' : 'border border-slate-300 text-slate-700'}`}>
            <ShoppingCart className="h-4 w-4" /> New Order
          </button>
          <button onClick={() => setView('orders')} className={`rounded-lg px-3 py-2 text-sm inline-flex items-center gap-1 ${view === 'orders' ? 'bg-slate-900 text-white' : 'border border-slate-300 text-slate-700'}`}>
            <UtensilsCrossed className="h-4 w-4" /> Orders ({orders.length})
          </button>
        </div>
      </div>

      {view === 'new' && (
        <div className="grid gap-4 md:grid-cols-[1fr_400px]">
          <form onSubmit={submitOrder} className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Order type</label>
                  <select value={orderType} onChange={(e) => setOrderType(e.target.value as any)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                    <option value="dine_in">Dine-in</option>
                    <option value="bar">Bar</option>
                    <option value="takeaway">Takeaway</option>
                    <option value="room_service">Room service</option>
                  </select>
                </div>
                {orderType === 'dine_in' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Table</label>
                    <select value={tableId} onChange={(e) => setTableId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                      <option value="">— No table —</option>
                      {tables.filter((t) => t.isActive).map((t) => <option key={t.id} value={t.id}>{t.name}{t.area ? ` (${t.area})` : ''}</option>)}
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Guest (optional)</label>
                  <input value={guestName} onChange={(e) => setGuestName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
                <input value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setCategoryFilter('')} className={`rounded-lg px-3 py-1.5 text-xs ${categoryFilter === '' ? 'bg-slate-900 text-white' : 'border border-slate-300 text-slate-700'}`}>All</button>
                {categories.filter((c) => c.isActive).map((c) => (
                  <button key={c.id} type="button" onClick={() => setCategoryFilter(c.id)} className={`rounded-lg px-3 py-1.5 text-xs ${categoryFilter === c.id ? 'bg-slate-900 text-white' : 'border border-slate-300 text-slate-700'}`}>{c.name}</button>
                ))}
              </div>
              {filteredItems.length === 0 && <div className="text-sm text-slate-500 text-center py-4">No menu items available.</div>}
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {filteredItems.map((item) => (
                  <button key={item.id} type="button" onClick={() => addToCart(item)} className="rounded-lg border border-slate-200 hover:border-slate-900 hover:bg-slate-50 p-3 text-left">
                    <div className="font-medium text-sm text-slate-900">{item.name}</div>
                    <div className="text-xs text-slate-500">{item.categoryName ?? 'Uncategorised'}</div>
                    <div className="mt-2 text-sm font-semibold text-slate-900">{item.sellingPrice.toLocaleString()} UGX</div>
                  </button>
                ))}
              </div>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-4 h-fit sticky top-6">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Cart</h2>
            {cart.length === 0 && <div className="text-sm text-slate-500 text-center py-6">Cart is empty.</div>}
            <div className="space-y-2">
              {cart.map((line) => (
                <div key={line.menuItem.id} className="rounded-lg border border-slate-100 p-2 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-slate-900">{line.menuItem.name}</span>
                    <button type="button" onClick={() => updateQty(line.menuItem.id, 0)} className="text-slate-400 hover:text-red-600"><X className="h-4 w-4" /></button>
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="inline-flex items-center gap-2">
                      <button type="button" onClick={() => updateQty(line.menuItem.id, line.quantity - 1)} className="rounded border border-slate-300 p-1"><Minus className="h-3 w-3" /></button>
                      <span className="text-sm w-8 text-center">{line.quantity}</span>
                      <button type="button" onClick={() => updateQty(line.menuItem.id, line.quantity + 1)} className="rounded border border-slate-300 p-1"><Plus className="h-3 w-3" /></button>
                    </div>
                    <span className="text-sm font-medium">{(line.menuItem.sellingPrice * line.quantity).toLocaleString()} UGX</span>
                  </div>
                  <input value={line.notes} onChange={(e) => setCart((prev) => prev.map((l) => l.menuItem.id === line.menuItem.id ? { ...l, notes: e.target.value } : l))} placeholder="Item notes (optional)" className="w-full rounded border border-slate-300 px-2 py-1 text-xs" />
                </div>
              ))}
            </div>
            {cart.length > 0 && (
              <>
                <div className="mt-4 pt-4 border-t border-slate-200 flex justify-between text-sm">
                  <span className="text-slate-600">Total</span>
                  <span className="font-semibold text-slate-900">{cartTotal.toLocaleString()} UGX</span>
                </div>
                {createOrderMut.isError && <div className="mt-2 text-sm text-red-600">{(createOrderMut.error as Error).message}</div>}
                <button type="button" onClick={submitOrder} disabled={createOrderMut.isPending} className="mt-3 w-full rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2 disabled:opacity-60">
                  {createOrderMut.isPending ? 'Creating…' : 'Create Order'}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {view === 'orders' && (
        <div className="space-y-3">
          <OrdersList orders={orders} onSelect={setOpenOrderId} />
        </div>
      )}

      {openOrderId && (
        <OrderDetailModal orderId={openOrderId} canServe={canServe} canPay={canPay} canManage={canManage} onClose={() => setOpenOrderId(null)} />
      )}
    </div>
  );
}

function OrdersList({ orders, onSelect }: { orders: OrderSummary[]; onSelect: (id: string) => void }) {
  const [filter, setFilter] = useState('');
  const filtered = filter ? orders.filter((o) => o.status === filter) : orders;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {['', 'open', 'sent_to_kitchen', 'preparing', 'ready', 'served', 'paid', 'cancelled'].map((s) => (
          <button key={s || 'all'} onClick={() => setFilter(s)} className={`rounded-lg px-3 py-1.5 text-xs ${filter === s ? 'bg-slate-900 text-white' : 'border border-slate-300 text-slate-700'}`}>
            {s === '' ? 'All' : s.replace(/_/g, ' ')}
          </button>
        ))}
      </div>
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Order #</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Table</th>
              <th className="px-4 py-3">Guest</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Total</th>
              <th className="px-4 py-3 text-right">Paid</th><th className="px-4 py-3 text-right">Balance</th>
              <th className="px-4 py-3">Payment</th><th className="px-4 py-3">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((o) => (
              <tr key={o.id} className="cursor-pointer hover:bg-slate-50" onClick={() => onSelect(o.id)}>
                <td className="px-4 py-2.5 font-mono text-xs">{o.orderNumber}</td>
                <td className="px-4 py-2.5 capitalize">{o.orderType.replace(/_/g, ' ')}</td>
                <td className="px-4 py-2.5">{o.tableName ?? '—'}</td>
                <td className="px-4 py-2.5">{o.guestName ?? '—'}</td>
                <td className="px-4 py-2.5 capitalize">{o.status.replace(/_/g, ' ')}</td>
                <td className="px-4 py-2.5 text-right">{o.total.toLocaleString()}</td>
                <td className="px-4 py-2.5 text-right">{o.paidAmount.toLocaleString()}</td>
                <td className="px-4 py-2.5 text-right">{o.balanceDue.toLocaleString()}</td>
                <td className="px-4 py-2.5 capitalize text-xs">{o.paymentStatus}</td>
                <td className="px-4 py-2.5 text-xs text-slate-500">{new Date(o.createdAt).toLocaleString()}</td>
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={10} className="px-4 py-8 text-center text-sm text-slate-500">No orders.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

function OrderDetailModal({ orderId, canServe, canPay, canManage, onClose }: { orderId: string; canServe: boolean; canPay: boolean; canManage: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [payMethod, setPayMethod] = useState<'cash' | 'mtn' | 'airtel' | 'bank' | 'credit' | 'room'>('cash');
  const [payReservationId, setPayReservationId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payRef, setPayRef] = useState('');
  const [payKey, setPayKey] = useState(() => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `k-${Date.now()}-${Math.random()}`));
  const [reversalPayId, setReversalPayId] = useState<string | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [cancelReason, setCancelReason] = useState('');

  const detailQuery = useQuery({ queryKey: ['pos-order', orderId], queryFn: () => apiFetch<OrderDetail>(`/api/pos/orders/${orderId}`) });
  const checkedInRes = useQuery({
    queryKey: ['acc-checked-in'],
    queryFn: () => apiFetch<{ data: { id: string; reservationNumber: string; guestName: string }[] }>('/api/accommodation/reservations?status=checked_in'),
    enabled: payMethod === 'room'
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['pos-order', orderId] });
    queryClient.invalidateQueries({ queryKey: ['pos-orders'] });
  };

  const sendKitchenMut = useMutation({ mutationFn: () => apiFetch(`/api/pos/orders/${orderId}/send-to-kitchen`, { method: 'POST' }), onSuccess: refresh });
  const serveMut = useMutation({
    mutationFn: () => apiFetch(`/api/pos/orders/${orderId}/serve`, { method: 'POST' }),
    onSuccess: () => { refresh(); queryClient.invalidateQueries({ queryKey: ['inventory-products'] }); queryClient.invalidateQueries({ queryKey: ['inventory-balances'] }); }
  });
  const cancelMut = useMutation({ mutationFn: () => apiFetch(`/api/pos/orders/${orderId}/cancel`, { method: 'POST', body: JSON.stringify({ reason: cancelReason || null }) }), onSuccess: refresh });
  const payMut = useMutation({
    mutationFn: () => apiFetch(`/api/pos/orders/${orderId}/payments`, {
      method: 'POST',
      body: JSON.stringify({
        method: payMethod,
        amount: Number(payAmount),
        reference: payRef.trim() || null,
        idempotencyKey: payKey,
        reservationId: payMethod === 'room' ? payReservationId : undefined
      })
    }),
    onSuccess: () => {
      setPayAmount(''); setPayRef(''); setPayReservationId('');
      setPayKey(typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `k-${Date.now()}-${Math.random()}`);
      refresh();
    }
  });
  const reversalMut = useMutation({
    mutationFn: (pid: string) => apiFetch(`/api/pos/orders/${orderId}/payments/${pid}/reversal-request`, {
      method: 'POST',
      body: JSON.stringify({ reason: reversalReason.trim() })
    }),
    onSuccess: () => { setReversalPayId(null); setReversalReason(''); refresh(); }
  });
  const addItemMut = useMutation({
    mutationFn: (mi: { id: string; productId: string; sellingPrice: number }) => apiFetch(`/api/pos/orders/${orderId}/items`, {
      method: 'POST',
      body: JSON.stringify({ menuItemId: mi.id, productId: mi.productId, quantity: 1, unitPrice: mi.sellingPrice })
    }),
    onSuccess: refresh
  });
  const removeItemMut = useMutation({
    mutationFn: (itemId: string) => apiFetch(`/api/pos/orders/${orderId}/items/${itemId}`, { method: 'DELETE' }),
    onSuccess: refresh
  });

  if (detailQuery.isLoading) return <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"><div className="bg-white rounded-2xl p-6 text-sm text-slate-500">Loading order…</div></div>;
  if (detailQuery.isError || !detailQuery.data) return <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"><div className="bg-white rounded-2xl p-6 space-y-3"><div className="text-sm text-red-600">Unable to load order.</div><button onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">Close</button></div></div>;

  const { order, items, history, payments } = detailQuery.data;
  const canSendKitchen = canManage && order.status === 'open';
  const canServeNow = canServe && !order.servedAt && !['paid', 'cancelled'].includes(order.status);
  const canCancel = canManage && ['open', 'sent_to_kitchen', 'preparing', 'ready'].includes(order.status);
  const canPayNow = canPay && order.status !== 'cancelled' && order.balanceDue > 0.0001;

  function printReceipt() {
    const itemRows = items.map((it) => `<tr><td>${it.nameSnapshot}</td><td class="r">${it.quantity}</td><td class="r">${it.unitPrice.toLocaleString()}</td><td class="r">${it.lineTotal.toLocaleString()}</td></tr>`).join('');
    const payRows = payments.map((p: any) => `<tr><td>${p.method}${p.reference ? ` (${p.reference})` : ''}</td><td class="r">${p.amount.toLocaleString()}</td><td>${new Date(p.paidAt).toLocaleString()}</td></tr>`).join('');
    printHtml(`Receipt ${order.orderNumber}`, `
      <h1>Rio Suites &amp; Hotel</h1>
      <div class="muted">Receipt ${order.orderNumber} · ${new Date(order.createdAt).toLocaleString()}</div>
      <table><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Unit</th><th class="r">Total</th></tr></thead><tbody>${itemRows}</tbody></table>
      <div class="tot"><span>Total</span><span>${order.total.toLocaleString()} UGX</span></div>
      <div class="tot"><span>Paid</span><span>${order.paidAmount.toLocaleString()} UGX</span></div>
      <div class="tot"><span>Balance</span><span>${order.balanceDue.toLocaleString()} UGX</span></div>
      ${payRows ? `<table><thead><tr><th>Payment</th><th class="r">Amount</th><th>Time</th></tr></thead><tbody>${payRows}</tbody></table>` : ''}
    `);
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-start justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-4xl bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-5 my-8">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{order.orderNumber} — {order.status.replace(/_/g, ' ')}</h2>
            <div className="text-xs text-slate-500">{order.orderType.replace(/_/g, ' ')}{order.tableName ? ` · ${order.tableName}` : ''}{order.guestName ? ` · ${order.guestName}` : ''}</div>
          </div>
          <button onClick={onClose} className="text-sm text-slate-500 hover:text-slate-800">Close</button>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">Total</div><div className="text-sm font-semibold text-slate-900">{order.total.toLocaleString()} UGX</div></div>
          <div className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">Paid</div><div className="text-sm font-semibold text-slate-900">{order.paidAmount.toLocaleString()} UGX</div></div>
          <div className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">Balance</div><div className="text-sm font-semibold text-slate-900">{order.balanceDue.toLocaleString()} UGX</div></div>
          <div className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">COGS</div><div className="text-sm font-semibold text-slate-900">{order.cogsAmount.toLocaleString()} UGX</div></div>
        </div>

        <div className="flex flex-wrap gap-2">
          {canSendKitchen && <button onClick={() => sendKitchenMut.mutate()} disabled={sendKitchenMut.isPending} className="rounded-lg bg-slate-900 text-white text-sm px-3 py-2 disabled:opacity-60">{sendKitchenMut.isPending ? 'Sending…' : 'Send to Kitchen'}</button>}
          {canServeNow && <button onClick={() => serveMut.mutate()} disabled={serveMut.isPending} className="rounded-lg bg-emerald-700 text-white text-sm px-3 py-2 disabled:opacity-60">{serveMut.isPending ? 'Serving…' : 'Serve (deduct stock)'}</button>}
          {canCancel && (
            <div className="inline-flex items-center gap-2">
              <input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Cancel reason" className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
              <button onClick={() => cancelMut.mutate()} disabled={cancelMut.isPending} className="rounded-lg border border-red-300 text-red-700 text-sm px-3 py-2">Cancel Order</button>
            </div>
          )}
        </div>

        {(sendKitchenMut.isError || serveMut.isError || cancelMut.isError) && (
          <div className="text-sm text-red-600">{((sendKitchenMut.error || serveMut.error || cancelMut.error) as Error).message}</div>
        )}

  <div>
  <h3 className="text-sm font-semibold text-slate-900 mb-2">Items</h3>
  <div className="rounded-xl border border-slate-200 overflow-hidden">
    <table className="w-full text-sm text-left">
      <thead className="bg-slate-50 text-xs uppercase text-slate-500">
        <tr><th className="px-3 py-2">Item</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2 text-right">Unit</th><th className="px-3 py-2 text-right">Total</th><th className="px-3 py-2">Notes</th>{order.status === 'open' && <th className="px-3 py-2"></th>}</tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {items.map((it) => (
          <tr key={it.id}>
            <td className="px-3 py-2">{it.nameSnapshot}</td>
            <td className="px-3 py-2 text-right">{it.quantity}</td>
            <td className="px-3 py-2 text-right">{it.unitPrice.toLocaleString()}</td>
            <td className="px-3 py-2 text-right">{it.lineTotal.toLocaleString()}</td>
            <td className="px-3 py-2 text-xs text-slate-500">{it.notes ?? '—'}</td>
            {order.status === 'open' && (
              <td className="px-3 py-2 text-right">
                <button onClick={() => removeItemMut.mutate(it.id)} disabled={removeItemMut.isPending} className="text-xs text-red-600">Remove</button>
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
  {order.status === 'open' && (
    <OpenOrderAddItems onAdd={(mi) => addItemMut.mutate(mi)} disabled={addItemMut.isPending} />
  )}
</div>

        {canPayNow && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Record Payment</h3>
                        <div className="grid gap-3 sm:grid-cols-4">
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as any)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                <option value="cash">Cash</option><option value="mtn">MTN Mobile Money</option><option value="airtel">Airtel Money</option>
                <option value="bank">Bank</option><option value="credit">Credit</option>
                <option value="room">Charge to Room</option>
              </select>
              <input type="number" step="0.01" min="0" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} placeholder="Amount" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Reference (optional)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <button onClick={() => payMut.mutate()} disabled={payMut.isPending || !payAmount || Number(payAmount) <= 0 || (payMethod === 'room' && !payReservationId)} className="rounded-lg bg-slate-900 text-white text-sm px-3 py-2 disabled:opacity-60">{payMut.isPending ? 'Recording…' : 'Add Payment'}</button>
              {payMethod === 'room' && (
                <select value={payReservationId} onChange={(e) => setPayReservationId(e.target.value)} className="sm:col-span-4 rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                  <option value="">Select checked-in guest…</option>
                  {(checkedInRes.data?.data ?? []).map((r) => (
                    <option key={r.id} value={r.id}>{r.reservationNumber} — {r.guestName}</option>
                  ))}
                </select>
              )}
            </div>
            {payMut.isError && <div className="text-sm text-red-600">{(payMut.error as Error).message}</div>}
            {payments.length > 0 && (
              <div className="space-y-1">
                <div className="text-xs font-medium text-slate-600">Payments</div>
                {payments.map((p: any) => (
  <div key={p.id} className="bg-white border border-slate-200 rounded px-2 py-1 space-y-1">
    <div className="flex items-center justify-between text-xs text-slate-700">
      <span className="capitalize">{p.method}{p.reference ? ` · ${p.reference}` : ''}{p.status === 'reversed' ? ' · REVERSED' : ''}</span>
      <span>{p.amount.toLocaleString()} UGX · {new Date(p.paidAt).toLocaleTimeString()}</span>
    </div>
    {p.status !== 'reversed' && p.method !== 'credit' && (
      <div>
        {reversalPayId === p.id ? (
          <div className="flex gap-2">
            <input value={reversalReason} onChange={(e) => setReversalReason(e.target.value)} placeholder="Reason" className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs" />
            <button onClick={() => reversalMut.mutate(p.id)} disabled={reversalMut.isPending || reversalReason.trim().length < 3} className="rounded bg-slate-900 text-white text-xs px-2 py-1">Submit</button>
            <button onClick={() => { setReversalPayId(null); setReversalReason(''); }} className="text-xs text-slate-500">Cancel</button>
          </div>
        ) : (
          <button onClick={() => setReversalPayId(p.id)} className="text-xs text-amber-700">Request reversal</button>
        )}
      </div>
    )}
  </div>
))}
              </div>
            )}
          </div>
        )}

        {history.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold text-slate-900 mb-2">History</h3>
            <div className="space-y-1 text-xs text-slate-600">
              {history.map((h) => (
                <div key={h.id}>{new Date(h.createdAt).toLocaleString()} — {h.fromStatus ?? 'new'} → {h.toStatus}{h.notes ? ` (${h.notes})` : ''}</div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function OpenOrderAddItems({ onAdd, disabled }: { onAdd: (mi: { id: string; productId: string; sellingPrice: number }) => void; disabled: boolean }) {
  const q = useQuery({ queryKey: ['pos-menu-items'], queryFn: () => apiFetch<{ data: { id: string; productId: string; name: string; sellingPrice: number; isAvailable: boolean }[] }>('/api/pos/menu-items') });
  const items = (q.data?.data ?? []).filter((i) => i.isAvailable);
  return (
    <div className="mt-3">
      <div className="text-xs font-medium text-slate-600 mb-1">Add item to this open order</div>
      <div className="flex flex-wrap gap-2">
        {items.map((m) => (
          <button key={m.id} type="button" disabled={disabled} onClick={() => onAdd({ id: m.id, productId: m.productId, sellingPrice: m.sellingPrice })} className="rounded-lg border border-slate-300 px-2 py-1 text-xs hover:border-slate-900 disabled:opacity-50">
            + {m.name} ({m.sellingPrice.toLocaleString()})
          </button>
        ))}
        {items.length === 0 && <span className="text-xs text-slate-500">No available menu items.</span>}
      </div>
    </div>
  );
}