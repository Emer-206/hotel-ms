import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';

type Location = { id: string; name: string; code: string; isActive: boolean };
type Supplier = { id: string; name: string };
type Product = {
  id: string;
  name: string;
  sku: string;
  purchaseUnitCode: string | null;
  stockUnitCode: string | null;
  purchaseToStockFactor: number;
  purchasePrice: number;
  totalStock: number;
};
type BalanceRow = {
  productId: string;
  productName: string;
  sku: string;
  stockUnitCode: string | null;
  locationId: string;
  locationName: string;
  quantity: number;
  avgCost: number;
  value: number;
  minStockLevel: number;
  reorderLevel: number;
  isLowStock: boolean;
  needsReorder: boolean;
};
type ReceiptRow = {
  id: string;
  receiptNumber: string;
  locationName: string;
  supplierName: string | null;
  invoiceRef: string | null;
  totalCost: number;
  receivedAt: string;
};
type MovementRow = {
  id: string;
  productName: string;
  sku: string;
  locationName: string;
  movementType: string;
  quantityChange: number;
  unitCost: number;
  valueChange: number;
  referenceType: string | null;
  reason: string | null;
  occurredAt: string;
};

export function StockPage() {
  const { hasPermission } = useAuth();
  const canReceive = hasPermission('inventory.receive');
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'balances' | 'receipts' | 'movements'>('balances');

  const locationsQuery = useQuery({
    queryKey: ['inventory-locations'],
    queryFn: () => apiFetch<{ data: Location[] }>('/api/inventory/locations')
  });
  const suppliersQuery = useQuery({
    queryKey: ['inventory-suppliers'],
    queryFn: () => apiFetch<{ data: Supplier[] }>('/api/inventory/suppliers')
  });
  const productsQuery = useQuery({
    queryKey: ['inventory-products'],
    queryFn: () => apiFetch<{ data: Product[] }>('/api/inventory/products')
  });

  const locations = locationsQuery.data?.data ?? [];
  const suppliers = suppliersQuery.data?.data ?? [];
  const products = productsQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Stock & Receiving</h1>
        <p className="text-sm text-slate-500 mt-1">Live stock balances, stock receiving and movement ledger.</p>
      </div>

      <div className="flex gap-2 border-b border-slate-200">
        {(['balances', 'receipts', 'movements'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 text-sm border-b-2 -mb-px transition capitalize ${
              tab === t ? 'border-slate-900 text-slate-900 font-medium' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t === 'receipts' ? 'Receive Stock & Receipts' : t}
          </button>
        ))}
      </div>

      {tab === 'balances' && <BalancesTab locations={locations} products={products} />}
      {tab === 'receipts' && (
        <ReceiptsTab
          canReceive={canReceive}
          locations={locations}
          suppliers={suppliers}
          products={products}
          onChanged={() => {
            queryClient.invalidateQueries({ queryKey: ['inventory-products'] });
            queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
            queryClient.invalidateQueries({ queryKey: ['inventory-receipts'] });
            queryClient.invalidateQueries({ queryKey: ['inventory-movements'] });
          }}
        />
      )}
      {tab === 'movements' && <MovementsTab products={products} locations={locations} />}
    </div>
  );
}

function BalancesTab({ locations, products }: { locations: Location[]; products: Product[] }) {
  const [locationId, setLocationId] = useState('');
  const [productId, setProductId] = useState('');
  const [lowOnly, setLowOnly] = useState(false);

  const query = useQuery({
    queryKey: ['inventory-balances', locationId, productId, lowOnly],
    queryFn: () => {
      const params = new URLSearchParams();
      if (locationId) params.set('locationId', locationId);
      if (productId) params.set('productId', productId);
      if (lowOnly) params.set('lowStock', 'true');
      return apiFetch<{ data: BalanceRow[]; summary: { totalValue: number } }>(`/api/inventory/stock/balances?${params.toString()}`);
    }
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-center">
        <select value={locationId} onChange={(e) => setLocationId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
          <option value="">All locations</option>
          {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <select value={productId} onChange={(e) => setProductId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
          <option value="">All products</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <label className="inline-flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} /> Low / reorder only
        </label>
        {query.data && (
          <div className="ml-auto text-sm text-slate-600">
            Total valuation: <span className="font-semibold text-slate-900">{query.data.summary.totalValue.toLocaleString()} UGX</span>
          </div>
        )}
      </div>

      {query.isLoading && <div className="text-sm text-slate-500">Loading balances…</div>}
      {query.isError && <div className="text-sm text-red-600">Unable to load balances.</div>}

      {query.data && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3 text-right">Quantity</th>
                <th className="px-4 py-3">Unit</th>
                <th className="px-4 py-3 text-right">Avg Cost</th>
                <th className="px-4 py-3 text-right">Value</th>
                <th className="px-4 py-3">Flag</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {query.data.data.map((b) => (
                <tr key={`${b.productId}-${b.locationId}`}>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-slate-900">{b.productName}</div>
                    <div className="text-xs font-mono text-slate-500">{b.sku}</div>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{b.locationName}</td>
                  <td className="px-4 py-2.5 text-right font-medium text-slate-900">{b.quantity}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{b.stockUnitCode ?? '—'}</td>
                  <td className="px-4 py-2.5 text-right text-slate-600">{b.avgCost.toLocaleString()}</td>
                  <td className="px-4 py-2.5 text-right text-slate-700">{b.value.toLocaleString()}</td>
                  <td className="px-4 py-2.5">
                    {b.isLowStock ? (
                      <span className="rounded-full bg-amber-50 text-amber-700 px-2 py-0.5 text-xs">Low</span>
                    ) : b.needsReorder ? (
                      <span className="rounded-full bg-slate-100 text-slate-600 px-2 py-0.5 text-xs">Reorder</span>
                    ) : (
                      <span className="text-xs text-slate-400">OK</span>
                    )}
                  </td>
                </tr>
              ))}
              {query.data.data.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">No stock balances yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

type ReceiptItemDraft = { productId: string; quantity: string; unitCost: string };

function ReceiptsTab({
  canReceive,
  locations,
  suppliers,
  products,
  onChanged
}: {
  canReceive: boolean;
  locations: Location[];
  suppliers: Supplier[];
  products: Product[];
  onChanged: () => void;
}) {
  const [locationId, setLocationId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [invoiceRef, setInvoiceRef] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<ReceiptItemDraft[]>([{ productId: '', quantity: '1', unitCost: '' }]);

  const receiptsQuery = useQuery({
    queryKey: ['inventory-receipts'],
    queryFn: () => apiFetch<{ data: ReceiptRow[] }>('/api/inventory/stock/receipts?limit=50')
  });

  const mutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/api/inventory/stock/receipts', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      setItems([{ productId: '', quantity: '1', unitCost: '' }]);
      setInvoiceRef('');
      setNotes('');
      onChanged();
    }
  });

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const payload = {
      locationId,
      supplierId: supplierId || null,
      invoiceRef: invoiceRef.trim() || null,
      notes: notes.trim() || null,
      items: items
        .filter((i) => i.productId)
        .map((i) => ({
          productId: i.productId,
          quantity: Number(i.quantity) || 0,
          unitCost: Number(i.unitCost) || 0
        }))
    };
    mutation.mutate(payload);
  }

  return (
    <div className="space-y-6">
      {canReceive && (
        <form onSubmit={onSubmit} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 uppercase tracking-wide">Record Stock Receipt</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Receiving location</label>
              <select required value={locationId} onChange={(e) => setLocationId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                <option value="">Select…</option>
                {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Supplier (optional)</label>
              <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                <option value="">— None —</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Invoice / reference</label>
              <input value={invoiceRef} onChange={(e) => setInvoiceRef(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-600">Items (quantity in purchase unit)</div>
            {items.map((item, idx) => {
              const prod = productMap.get(item.productId);
              const factor = prod?.purchaseToStockFactor ?? 1;
              const qty = Number(item.quantity) || 0;
              const cost = Number(item.unitCost) || 0;
              const stockQty = qty * factor;
              return (
                <div key={idx} className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] items-end">
                  <select
                    required
                    value={item.productId}
                    onChange={(e) => {
                      const p = productMap.get(e.target.value);
                      setItems((prev) =>
                        prev.map((it, i) =>
                          i === idx ? { ...it, productId: e.target.value, unitCost: it.unitCost || String(p?.purchasePrice ?? '') } : it
                        )
                      );
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Select product…</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.sku}) — {p.purchaseUnitCode ?? '?'} → {p.stockUnitCode ?? '?'} ×{p.purchaseToStockFactor}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    placeholder="Qty"
                    value={item.quantity}
                    onChange={(e) => setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, quantity: e.target.value } : it)))}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    placeholder="Unit cost"
                    value={item.unitCost}
                    onChange={(e) => setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, unitCost: e.target.value } : it)))}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <div className="text-xs text-slate-500 pb-2">
                    Stock: {stockQty} {prod?.stockUnitCode ?? ''} · {(qty * cost).toLocaleString()} UGX
                  </div>
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="pb-2 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => setItems((prev) => [...prev, { productId: '', quantity: '1', unitCost: '' }])}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900"
            >
              <Plus className="h-3.5 w-3.5" /> Add item
            </button>
          </div>

          {mutation.isError && <div className="text-sm text-red-600">{(mutation.error as Error).message}</div>}

          <div className="flex justify-end">
            <button type="submit" disabled={mutation.isPending || !locationId || items.length === 0} className="rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium px-4 py-2 disabled:opacity-60">
              {mutation.isPending ? 'Posting…' : 'Post Receipt'}
            </button>
          </div>
        </form>
      )}

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="px-4 py-3 border-b border-slate-100 text-sm font-semibold text-slate-900">Recent Receipts</div>
        {receiptsQuery.isLoading && <div className="p-4 text-sm text-slate-500">Loading…</div>}
        {receiptsQuery.data && (
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Receipt #</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3 text-right">Total Cost</th>
                <th className="px-4 py-3">Received</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {receiptsQuery.data.data.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-mono text-xs">{r.receiptNumber}</td>
                  <td className="px-4 py-2.5">{r.locationName}</td>
                  <td className="px-4 py-2.5 text-slate-600">{r.supplierName ?? '—'}</td>
                  <td className="px-4 py-2.5 text-slate-600">{r.invoiceRef ?? '—'}</td>
                  <td className="px-4 py-2.5 text-right">{r.totalCost.toLocaleString()}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{new Date(r.receivedAt).toLocaleString()}</td>
                </tr>
              ))}
              {receiptsQuery.data.data.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-sm text-slate-500">No receipts yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function MovementsTab({ products, locations }: { products: Product[]; locations: Location[] }) {
  const [productId, setProductId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [movementType, setMovementType] = useState('');

  const query = useQuery({
    queryKey: ['inventory-movements', productId, locationId, movementType],
    queryFn: () => {
      const params = new URLSearchParams({ limit: '200' });
      if (productId) params.set('productId', productId);
      if (locationId) params.set('locationId', locationId);
      if (movementType) params.set('movementType', movementType);
      return apiFetch<{ data: MovementRow[] }>(`/api/inventory/stock/movements?${params.toString()}`);
    }
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <select value={productId} onChange={(e) => setProductId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
          <option value="">All products</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select value={locationId} onChange={(e) => setLocationId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
          <option value="">All locations</option>
          {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <select value={movementType} onChange={(e) => setMovementType(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
          <option value="">All types</option>
          <option value="receipt">Receipt</option>
          <option value="transfer_out">Transfer out</option>
          <option value="transfer_in">Transfer in</option>
          <option value="wastage">Wastage</option>
          <option value="breakage">Breakage</option>
          <option value="expired">Expired</option>
          <option value="internal_use">Internal use</option>
          <option value="adjustment_in">Adjustment in</option>
          <option value="adjustment_out">Adjustment out</option>
          <option value="stocktake_adjustment">Stocktake adjustment</option>
        </select>
      </div>

      {query.isLoading && <div className="text-sm text-slate-500">Loading movements…</div>}
      {query.data && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Qty Change</th>
                <th className="px-4 py-3 text-right">Unit Cost</th>
                <th className="px-4 py-3 text-right">Value Change</th>
                <th className="px-4 py-3">Reason / Ref</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {query.data.data.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">{new Date(m.occurredAt).toLocaleString()}</td>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-slate-900">{m.productName}</div>
                    <div className="text-xs font-mono text-slate-500">{m.sku}</div>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{m.locationName}</td>
                  <td className="px-4 py-2.5 text-xs capitalize text-slate-600">{m.movementType.replace(/_/g, ' ')}</td>
                  <td className={`px-4 py-2.5 text-right font-medium ${m.quantityChange < 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                    {m.quantityChange > 0 ? '+' : ''}{m.quantityChange}
                  </td>
                  <td className="px-4 py-2.5 text-right text-slate-600">{m.unitCost.toLocaleString()}</td>
                  <td className={`px-4 py-2.5 text-right ${m.valueChange < 0 ? 'text-red-600' : 'text-slate-700'}`}>
                    {m.valueChange.toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{m.reason ?? m.referenceType ?? '—'}</td>
                </tr>
              ))}
              {query.data.data.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500">No movements found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}