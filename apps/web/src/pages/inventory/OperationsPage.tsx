import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, ArrowLeft } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';

type Location = { id: string; name: string };
type Product = { id: string; name: string; sku: string; stockUnitCode: string | null; purchasePrice: number; totalStock: number };

export function OperationsPage() {
  const [tab, setTab] = useState<'transfers' | 'adjustments' | 'stocktake'>('transfers');
  const locationsQuery = useQuery({ queryKey: ['inventory-locations'], queryFn: () => apiFetch<{ data: Location[] }>('/api/inventory/locations') });
  const productsQuery = useQuery({ queryKey: ['inventory-products'], queryFn: () => apiFetch<{ data: Product[] }>('/api/inventory/products') });
  const locations = locationsQuery.data?.data ?? [];
  const products = productsQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Stock Operations</h1>
        <p className="text-sm text-slate-500 mt-1">Transfers, breakages/adjustments and stocktaking.</p>
      </div>

      <div className="flex gap-2 border-b border-slate-200">
        {(['transfers', 'adjustments', 'stocktake'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 text-sm border-b-2 -mb-px transition capitalize ${
              tab === t ? 'border-slate-900 text-slate-900 font-medium' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'transfers' && <TransfersTab locations={locations} products={products} />}
      {tab === 'adjustments' && <AdjustmentsTab locations={locations} products={products} />}
      {tab === 'stocktake' && <StocktakeTab locations={locations} />}
    </div>
  );
}

type TransferDraft = { productId: string; quantity: string };

function TransfersTab({ locations, products }: { locations: Location[]; products: Product[] }) {
  const queryClient = useQueryClient();
  const [fromLocationId, setFromLocationId] = useState('');
  const [toLocationId, setToLocationId] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<TransferDraft[]>([{ productId: '', quantity: '1' }]);

  const transfersQuery = useQuery({
    queryKey: ['inventory-transfers'],
    queryFn: () =>
      apiFetch<{ data: { id: string; transferNumber: string; fromLocationName: string; toLocationName: string; status: string; createdAt: string }[] }>(
        '/api/inventory/stock/transfers'
      )
  });

  const mutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/api/inventory/stock/transfers', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      setItems([{ productId: '', quantity: '1' }]);
      setNotes('');
      queryClient.invalidateQueries({ queryKey: ['inventory-transfers'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-products'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-movements'] });
    }
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    mutation.mutate({
      fromLocationId,
      toLocationId,
      notes: notes.trim() || null,
      items: items.filter((i) => i.productId).map((i) => ({ productId: i.productId, quantity: Number(i.quantity) || 0 }))
    });
  }

  return (
    <div className="space-y-6">
      <form onSubmit={onSubmit} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900 uppercase tracking-wide">New Stock Transfer</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">From location</label>
            <select required value={fromLocationId} onChange={(e) => setFromLocationId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="">Select…</option>
              {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">To location</label>
            <select required value={toLocationId} onChange={(e) => setToLocationId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="">Select…</option>
              {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-600">Items</div>
          {items.map((item, idx) => (
            <div key={idx} className="grid gap-2 sm:grid-cols-[2fr_1fr_auto] items-end">
              <select
                required
                value={item.productId}
                onChange={(e) => setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, productId: e.target.value } : it)))}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">Select product…</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.sku}) — total {p.totalStock} {p.stockUnitCode ?? ''}</option>
                ))}
              </select>
              <input
                type="number"
                step="0.001"
                min="0.001"
                required
                value={item.quantity}
                onChange={(e) => setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, quantity: e.target.value } : it)))}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button type="button" onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))} className="pb-2 text-slate-400 hover:text-red-600">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          <button type="button" onClick={() => setItems((prev) => [...prev, { productId: '', quantity: '1' }])} className="inline-flex items-center gap-1 text-xs font-medium text-teal-700">
            <Plus className="h-3.5 w-3.5" /> Add item
          </button>
        </div>
        {mutation.isError && <div className="text-sm text-red-600">{(mutation.error as Error).message}</div>}
        <div className="flex justify-end">
          <button type="submit" disabled={mutation.isPending} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2 disabled:opacity-60">
            {mutation.isPending ? 'Transferring…' : 'Post Transfer'}
          </button>
        </div>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="px-4 py-3 border-b border-slate-100 text-sm font-semibold text-slate-900">Recent Transfers</div>
        {transfersQuery.data && (
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Transfer #</th>
                <th className="px-4 py-3">From</th>
                <th className="px-4 py-3">To</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transfersQuery.data.data.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-2.5 font-mono text-xs">{t.transferNumber}</td>
                  <td className="px-4 py-2.5">{t.fromLocationName}</td>
                  <td className="px-4 py-2.5">{t.toLocationName}</td>
                  <td className="px-4 py-2.5 capitalize">{t.status}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{new Date(t.createdAt).toLocaleString()}</td>
                </tr>
              ))}
              {transfersQuery.data.data.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-sm text-slate-500">No transfers yet.</td></tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

type AdjustmentDraft = { productId: string; quantity: string; unitCost: string };

function AdjustmentsTab({ locations, products }: { locations: Location[]; products: Product[] }) {
  const queryClient = useQueryClient();
  const [locationId, setLocationId] = useState('');
  const [adjustmentType, setAdjustmentType] = useState('breakage');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<AdjustmentDraft[]>([{ productId: '', quantity: '1', unitCost: '' }]);

  const adjustmentsQuery = useQuery({
    queryKey: ['inventory-adjustments'],
    queryFn: () =>
      apiFetch<{ data: { id: string; adjustmentNumber: string; locationName: string; adjustmentType: string; status: string; reason: string; createdAt: string }[] }>(
        '/api/inventory/stock/adjustments'
      )
  });

  const mutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/api/inventory/stock/adjustments', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      setItems([{ productId: '', quantity: '1', unitCost: '' }]);
      setReason('');
      setNotes('');
      queryClient.invalidateQueries({ queryKey: ['inventory-adjustments'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-products'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-movements'] });
    }
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    mutation.mutate({
      locationId,
      adjustmentType,
      reason,
      notes: notes.trim() || null,
      items: items
        .filter((i) => i.productId)
        .map((i) => ({
          productId: i.productId,
          quantity: Number(i.quantity) || 0,
          unitCost: i.unitCost ? Number(i.unitCost) : undefined
        }))
    });
  }

  return (
    <div className="space-y-6">
      <form onSubmit={onSubmit} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900 uppercase tracking-wide">Record Breakage / Wastage / Adjustment</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Location</label>
            <select required value={locationId} onChange={(e) => setLocationId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="">Select…</option>
              {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Type</label>
            <select value={adjustmentType} onChange={(e) => setAdjustmentType(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="breakage">Breakage</option>
              <option value="wastage">Wastage</option>
              <option value="expired">Expired</option>
              <option value="internal_use">Internal use</option>
              <option value="adjustment_out">Adjustment out (decrease)</option>
              <option value="adjustment_in">Adjustment in (increase)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Reason</label>
            <input required value={reason} onChange={(e) => setReason(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-600">Items</div>
          {items.map((item, idx) => (
            <div key={idx} className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_auto] items-end">
              <select
                required
                value={item.productId}
                onChange={(e) => setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, productId: e.target.value } : it)))}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">Select product…</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.sku}) — total {p.totalStock} {p.stockUnitCode ?? ''}</option>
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
                placeholder="Unit cost (optional)"
                value={item.unitCost}
                onChange={(e) => setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, unitCost: e.target.value } : it)))}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button type="button" onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))} className="pb-2 text-slate-400 hover:text-red-600">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          <button type="button" onClick={() => setItems((prev) => [...prev, { productId: '', quantity: '1', unitCost: '' }])} className="inline-flex items-center gap-1 text-xs font-medium text-teal-700">
            <Plus className="h-3.5 w-3.5" /> Add item
          </button>
        </div>
        {mutation.isError && <div className="text-sm text-red-600">{(mutation.error as Error).message}</div>}
        <div className="flex justify-end">
          <button type="submit" disabled={mutation.isPending} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2 disabled:opacity-60">
            {mutation.isPending ? 'Posting…' : 'Post Adjustment'}
          </button>
        </div>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="px-4 py-3 border-b border-slate-100 text-sm font-semibold text-slate-900">Recent Adjustments</div>
        {adjustmentsQuery.data && (
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Adj #</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {adjustmentsQuery.data.data.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-2.5 font-mono text-xs">{a.adjustmentNumber}</td>
                  <td className="px-4 py-2.5">{a.locationName}</td>
                  <td className="px-4 py-2.5 capitalize">{a.adjustmentType.replace(/_/g, ' ')}</td>
                  <td className="px-4 py-2.5 text-slate-600">{a.reason}</td>
                  <td className="px-4 py-2.5 capitalize">{a.status}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{new Date(a.createdAt).toLocaleString()}</td>
                </tr>
              ))}
              {adjustmentsQuery.data.data.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-6 text-center text-sm text-slate-500">No adjustments yet.</td></tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

type CountRow = { id: string; countNumber: string; locationName: string; status: string; createdAt: string };

function StocktakeTab({ locations }: { locations: Location[] }) {
  const { hasPermission } = useAuth();
  const canCount = hasPermission('inventory.count');
  const canPost = hasPermission('inventory.adjust');
  const queryClient = useQueryClient();
  const [locationId, setLocationId] = useState('');
  const [selectedCountId, setSelectedCountId] = useState<string | null>(null);

  const countsQuery = useQuery({
    queryKey: ['inventory-counts'],
    queryFn: () => apiFetch<{ data: CountRow[] }>('/api/inventory/stock/counts')
  });

  const createMutation = useMutation({
    mutationFn: () => apiFetch<{ data: { id: string } }>('/api/inventory/stock/counts', { method: 'POST', body: JSON.stringify({ locationId }) }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['inventory-counts'] });
      setSelectedCountId(res.data.id);
    }
  });

  if (selectedCountId) {
    return (
      <CountDetail
        countId={selectedCountId}
        canCount={canCount}
        canPost={canPost}
        onBack={() => {
          setSelectedCountId(null);
          queryClient.invalidateQueries({ queryKey: ['inventory-counts'] });
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {canCount && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Count location</label>
            <select value={locationId} onChange={(e) => setLocationId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="">Select…</option>
              {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </div>
          <button
            onClick={() => createMutation.mutate()}
            disabled={!locationId || createMutation.isPending}
            className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2 disabled:opacity-60"
          >
            {createMutation.isPending ? 'Creating…' : 'Start Stocktake'}
          </button>
          {createMutation.isError && <span className="text-sm text-red-600">{(createMutation.error as Error).message}</span>}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="px-4 py-3 border-b border-slate-100 text-sm font-semibold text-slate-900">Stocktake Sessions</div>
        {countsQuery.data && (
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Count #</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Open</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {countsQuery.data.data.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-2.5 font-mono text-xs">{c.countNumber}</td>
                  <td className="px-4 py-2.5">{c.locationName}</td>
                  <td className="px-4 py-2.5 capitalize">{c.status}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{new Date(c.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-2.5 text-right">
                    <button onClick={() => setSelectedCountId(c.id)} className="text-xs font-medium text-teal-700 hover:text-teal-900">Open</button>
                  </td>
                </tr>
              ))}
              {countsQuery.data.data.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-sm text-slate-500">No stocktakes yet.</td></tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

type CountItem = {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  stockUnitCode: string | null;
  systemQuantity: number;
  countedQuantity: number;
  difference: number;
  reason: string | null;
  unitCost: number;
  adjustmentValue: number;
};

function CountDetail({ countId, canCount, canPost, onBack }: { countId: string; canCount: boolean; canPost: boolean; onBack: () => void }) {
  const queryClient = useQueryClient();
  const [edits, setEdits] = useState<Record<string, { counted: string; reason: string }>>({});

  const query = useQuery({
    queryKey: ['inventory-count', countId],
    queryFn: () => apiFetch<{ count: { id: string; countNumber: string; locationName: string; status: string }; items: CountItem[] }>(`/api/inventory/stock/counts/${countId}`)
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/inventory/stock/counts/${countId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          items: Object.entries(edits).map(([id, v]) => ({
            id,
            countedQuantity: Number(v.counted) || 0,
            reason: v.reason || null
          }))
        })
      }),
    onSuccess: () => {
      setEdits({});
      queryClient.invalidateQueries({ queryKey: ['inventory-count', countId] });
    }
  });

  const submitMutation = useMutation({
    mutationFn: () => apiFetch(`/api/inventory/stock/counts/${countId}/submit`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['inventory-count', countId] })
  });

  const postMutation = useMutation({
    mutationFn: () => apiFetch(`/api/inventory/stock/counts/${countId}/post`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory-count', countId] });
      queryClient.invalidateQueries({ queryKey: ['inventory-counts'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-products'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-movements'] });
    }
  });

  if (query.isLoading) return <div className="text-sm text-slate-500">Loading stocktake…</div>;
  if (query.isError || !query.data) return <div className="text-sm text-red-600">Unable to load stocktake.</div>;

  const { count, items } = query.data;
  const isDraft = count.status === 'draft';
  const isSubmitted = count.status === 'submitted';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={onBack} className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{count.countNumber} — {count.locationName}</h2>
            <div className="text-xs text-slate-500 capitalize">Status: {count.status}</div>
          </div>
        </div>
        <div className="flex gap-2">
          {isDraft && canCount && (
            <button
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending || Object.keys(edits).length === 0}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {saveMutation.isPending ? 'Saving…' : 'Save Counts'}
            </button>
          )}
          {isDraft && canCount && (
            <button
              onClick={() => submitMutation.mutate()}
              disabled={submitMutation.isPending}
              className="rounded-lg bg-slate-900 text-white text-sm font-medium px-3 py-2"
            >
              {submitMutation.isPending ? 'Submitting…' : 'Submit for Posting'}
            </button>
          )}
          {isSubmitted && canPost && (
            <button
              onClick={() => postMutation.mutate()}
              disabled={postMutation.isPending}
              className="rounded-lg bg-emerald-700 text-white text-sm font-medium px-3 py-2"
            >
              {postMutation.isPending ? 'Posting…' : 'Approve & Post'}
            </button>
          )}
        </div>
      </div>

      {(saveMutation.isError || submitMutation.isError || postMutation.isError) && (
        <div className="text-sm text-red-600">
          {((saveMutation.error || submitMutation.error || postMutation.error) as Error).message}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Product</th>
              <th className="px-4 py-3 text-right">System</th>
              <th className="px-4 py-3 text-right">Counted</th>
              <th className="px-4 py-3 text-right">Difference</th>
              <th className="px-4 py-3">Reason</th>
              <th className="px-4 py-3 text-right">Unit Cost</th>
              <th className="px-4 py-3 text-right">Value</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item) => {
              const edit = edits[item.id];
              const countedStr = edit ? edit.counted : String(item.countedQuantity);
              const reasonStr = edit ? edit.reason : item.reason ?? '';
              const countedNum = Number(countedStr) || 0;
              const diff = countedNum - item.systemQuantity;
              const value = diff * item.unitCost;
              return (
                <tr key={item.id}>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-slate-900">{item.productName}</div>
                    <div className="text-xs font-mono text-slate-500">{item.sku}</div>
                  </td>
                  <td className="px-4 py-2.5 text-right text-slate-600">{item.systemQuantity}</td>
                  <td className="px-4 py-2.5 text-right">
                    {isDraft ? (
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        value={countedStr}
                        onChange={(e) =>
                          setEdits((prev) => ({
                            ...prev,
                            [item.id]: { counted: e.target.value, reason: prev[item.id]?.reason ?? item.reason ?? '' }
                          }))
                        }
                        className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-sm text-right"
                      />
                    ) : (
                      <span>{item.countedQuantity}</span>
                    )}
                  </td>
                  <td className={`px-4 py-2.5 text-right font-medium ${diff < 0 ? 'text-red-600' : diff > 0 ? 'text-emerald-600' : 'text-slate-500'}`}>
                    {diff > 0 ? '+' : ''}{diff}
                  </td>
                  <td className="px-4 py-2.5">
                    {isDraft ? (
                      <input
                        value={reasonStr}
                        placeholder="Reason for variance"
                        onChange={(e) =>
                          setEdits((prev) => ({
                            ...prev,
                            [item.id]: { counted: prev[item.id]?.counted ?? String(item.countedQuantity), reason: e.target.value }
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 px-2 py-1 text-sm"
                      />
                    ) : (
                      <span className="text-xs text-slate-600">{item.reason ?? '—'}</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right text-slate-600">{item.unitCost.toLocaleString()}</td>
                  <td className="px-4 py-2.5 text-right text-slate-700">{value.toLocaleString()}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}