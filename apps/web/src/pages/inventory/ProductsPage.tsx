import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, AlertTriangle } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';

type ProductRow = {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  description: string | null;
  categoryId: string | null;
  categoryName: string | null;
  departmentId: string | null;
  departmentName: string | null;
  defaultLocationId: string | null;
  defaultLocationName: string | null;
  purchaseUnitId: string;
  purchaseUnitCode: string | null;
  stockUnitId: string;
  stockUnitCode: string | null;
  sellingUnitId: string | null;
  purchaseToStockFactor: number;
  purchasePrice: number;
  sellingPrice: number;
  minStockLevel: number;
  reorderLevel: number;
  isActive: boolean;
  isRecipeBased: boolean;
  totalStock: number;
  isLowStock: boolean;
};

type Option = { id: string; name: string; code?: string; isActive?: boolean };

export function ProductsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('inventory.receive');
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<ProductRow | null>(null);

  const productsQuery = useQuery({
    queryKey: ['inventory-products'],
    queryFn: () => apiFetch<{ data: ProductRow[] }>('/api/inventory/products')
  });
  const categoriesQuery = useQuery({
    queryKey: ['inventory-categories'],
    queryFn: () => apiFetch<{ data: { id: string; name: string; isActive: boolean }[] }>('/api/inventory/categories')
  });
  const locationsQuery = useQuery({
    queryKey: ['inventory-locations'],
    queryFn: () => apiFetch<{ data: { id: string; name: string; isActive: boolean }[] }>('/api/inventory/locations')
  });
  const unitsQuery = useQuery({
    queryKey: ['inventory-units'],
    queryFn: () => apiFetch<{ data: { id: string; code: string; name: string; isActive: boolean }[] }>('/api/inventory/units')
  });
  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: () => apiFetch<{ data: { id: string; name: string }[] }>('/api/departments')
  });

  const categories = categoriesQuery.data?.data ?? [];
  const locations = locationsQuery.data?.data ?? [];
  const units = unitsQuery.data?.data ?? [];
  const departments = departmentsQuery.data?.data ?? [];

  const filtered = useMemo(() => {
    const list = productsQuery.data?.data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.categoryName ?? '').toLowerCase().includes(q)
    );
  }, [productsQuery.data, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Inventory Products</h1>
          <p className="text-sm text-slate-500 mt-1">Products, purchase units, stock units and stock levels.</p>
        </div>
        {canManage && (
          <button
            onClick={() => {
              setEditing(null);
              setShowModal(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium px-4 py-2"
          >
            <Plus className="h-4 w-4" /> Add Product
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search product name, SKU, category…"
          className="flex-1 min-w-[220px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </div>

      {productsQuery.isLoading && <div className="text-sm text-slate-500">Loading products…</div>}
      {productsQuery.isError && <div className="text-sm text-red-600">Unable to load products.</div>}

      {productsQuery.data && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Units</th>
                <th className="px-4 py-3 text-right">Purchase</th>
                <th className="px-4 py-3 text-right">Selling</th>
                <th className="px-4 py-3 text-right">Total Stock</th>
                <th className="px-4 py-3 text-right">Min / Reorder</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{p.sku}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{p.name}</div>
                    {p.defaultLocationName && <div className="text-xs text-slate-500">{p.defaultLocationName}</div>}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{p.categoryName ?? '—'}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <div>Purchase: {p.purchaseUnitCode ?? '—'}</div>
                    <div>Stock: {p.stockUnitCode ?? '—'} (×{p.purchaseToStockFactor})</div>
                  </td>
                  <td className="px-4 py-3 text-right text-slate-700">{p.purchasePrice.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right text-slate-700">{p.sellingPrice.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="font-medium text-slate-900">{p.totalStock}</div>
                    {p.isLowStock && (
                      <div className="inline-flex items-center gap-1 text-[11px] text-amber-700">
                        <AlertTriangle className="h-3 w-3" /> Low
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-slate-600">
                    {p.minStockLevel} / {p.reorderLevel}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        p.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {p.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {canManage && (
                      <button
                        onClick={() => {
                          setEditing(p);
                          setShowModal(true);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900"
                      >
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-sm text-slate-500">
                    No products found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {showModal && (
        <ProductModal
          product={editing}
          categories={categories}
          locations={locations}
          units={units}
          departments={departments}
          onClose={() => setShowModal(false)}
          onSaved={() => {
            setShowModal(false);
            queryClient.invalidateQueries({ queryKey: ['inventory-products'] });
          }}
        />
      )}
    </div>
  );
}

function ProductModal({
  product,
  categories,
  locations,
  units,
  departments,
  onClose,
  onSaved
}: {
  product: ProductRow | null;
  categories: Option[];
  locations: Option[];
  units: { id: string; code: string; name: string }[];
  departments: Option[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = Boolean(product);
  const [sku, setSku] = useState(product?.sku ?? '');
  const [name, setName] = useState(product?.name ?? '');
  const [barcode, setBarcode] = useState(product?.barcode ?? '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [categoryId, setCategoryId] = useState(product?.categoryId ?? '');
  const [departmentId, setDepartmentId] = useState(product?.departmentId ?? '');
  const [defaultLocationId, setDefaultLocationId] = useState(product?.defaultLocationId ?? '');
  const [purchaseUnitId, setPurchaseUnitId] = useState(product?.purchaseUnitId ?? '');
  const [stockUnitId, setStockUnitId] = useState(product?.stockUnitId ?? '');
  const [sellingUnitId, setSellingUnitId] = useState(product?.sellingUnitId ?? '');
  const [factor, setFactor] = useState(product ? String(product.purchaseToStockFactor) : '1');
  const [purchasePrice, setPurchasePrice] = useState(product ? String(product.purchasePrice) : '0');
  const [sellingPrice, setSellingPrice] = useState(product ? String(product.sellingPrice) : '0');
  const [minStock, setMinStock] = useState(product ? String(product.minStockLevel) : '0');
  const [reorder, setReorder] = useState(product ? String(product.reorderLevel) : '0');
  const [isActive, setIsActive] = useState(product?.isActive ?? true);
  const [isRecipeBased, setIsRecipeBased] = useState(product?.isRecipeBased ?? false);

  const mutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      product
        ? apiFetch(`/api/inventory/products/${product.id}`, { method: 'PATCH', body: JSON.stringify(payload) })
        : apiFetch('/api/inventory/products', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: onSaved
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const payload: Record<string, unknown> = {
      sku: sku.trim(),
      barcode: barcode.trim() || null,
      name: name.trim(),
      description: description.trim() || null,
      categoryId: categoryId || null,
      departmentId: departmentId || null,
      defaultLocationId: defaultLocationId || null,
      purchaseUnitId,
      stockUnitId,
      sellingUnitId: sellingUnitId || null,
      purchaseToStockFactor: Number(factor) || 1,
      purchasePrice: Number(purchasePrice) || 0,
      sellingPrice: Number(sellingPrice) || 0,
      minStockLevel: Number(minStock) || 0,
      reorderLevel: Number(reorder) || 0,
      isActive,
      isRecipeBased
    };
    mutation.mutate(payload);
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <form onSubmit={onSubmit} className="w-full max-w-2xl bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">{isEdit ? 'Edit Product' : 'Add Product'}</h2>
          <button type="button" onClick={onClose} className="text-sm text-slate-500 hover:text-slate-800">Close</button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">SKU</label>
            <input required value={sku} onChange={(e) => setSku(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Barcode</label>
            <input value={barcode} onChange={(e) => setBarcode(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Name</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
            <input value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
            <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="">— None —</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Department</label>
            <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="">— None —</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Default location</label>
            <select value={defaultLocationId} onChange={(e) => setDefaultLocationId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="">— None —</option>
              {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Purchase unit</label>
            <select required value={purchaseUnitId} onChange={(e) => setPurchaseUnitId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="">Select…</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.code} — {u.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Stock unit</label>
            <select required value={stockUnitId} onChange={(e) => setStockUnitId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="">Select…</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.code} — {u.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Selling unit</label>
            <select value={sellingUnitId} onChange={(e) => setSellingUnitId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="">— None —</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.code} — {u.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Purchase → Stock factor</label>
            <input type="number" step="0.0001" min="0.0001" value={factor} onChange={(e) => setFactor(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <div className="text-[11px] text-slate-500 mt-1">e.g. 1 Crate = 24 Bottles → 24</div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Purchase price (per purchase unit)</label>
            <input type="number" step="0.01" min="0" value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Selling price</label>
            <input type="number" step="0.01" min="0" value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Min stock level</label>
            <input type="number" step="0.001" min="0" value={minStock} onChange={(e) => setMinStock(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Reorder level</label>
            <input type="number" step="0.001" min="0" value={reorder} onChange={(e) => setReorder(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </div>

        <div className="flex flex-wrap gap-4 text-sm text-slate-700">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Active
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={isRecipeBased} onChange={(e) => setIsRecipeBased(e.target.checked)} /> Recipe-based
          </label>
        </div>

        {mutation.isError && <div className="text-sm text-red-600">{(mutation.error as Error).message}</div>}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700">Cancel</button>
          <button type="submit" disabled={mutation.isPending} className="rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium px-4 py-2 disabled:opacity-60">
            {mutation.isPending ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Product'}
          </button>
        </div>
      </form>
    </div>
  );
}