import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';

type Table = { id: string; code: string; name: string; area: string | null; capacity: number; status: string; isActive: boolean };
type MenuCategory = { id: string; name: string; description: string | null; sortOrder: number; isActive: boolean };
type MenuItem = { id: string; categoryId: string | null; categoryName: string | null; productId: string; productName: string; productSku: string; name: string; sellingPrice: number; isAvailable: boolean };
type Product = { id: string; name: string; sku: string; sellingPrice: number };

export function PosSetupPage() {
  const [tab, setTab] = useState<'tables' | 'categories' | 'items'>('tables');
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">POS Setup</h1>
        <p className="text-sm text-slate-500 mt-1">Restaurant tables, menu categories and menu items.</p>
      </div>
      <div className="flex gap-2 border-b border-slate-200">
        {(['tables', 'categories', 'items'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 text-sm border-b-2 -mb-px capitalize ${tab === t ? 'border-slate-900 text-slate-900 font-medium' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{t}</button>
        ))}
      </div>
      {tab === 'tables' && <TablesTab />}
      {tab === 'categories' && <CategoriesTab />}
      {tab === 'items' && <ItemsTab />}
    </div>
  );
}

function TablesTab() {
  const queryClient = useQueryClient();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [area, setArea] = useState('');
  const [capacity, setCapacity] = useState('4');
  const query = useQuery({ queryKey: ['pos-tables'], queryFn: () => apiFetch<{ data: Table[] }>('/api/pos/tables') });
  const createMut = useMutation({
    mutationFn: () => apiFetch('/api/pos/tables', { method: 'POST', body: JSON.stringify({ code, name, area: area.trim() || null, capacity: Number(capacity) || 4 }) }),
    onSuccess: () => { setCode(''); setName(''); setArea(''); setCapacity('4'); queryClient.invalidateQueries({ queryKey: ['pos-tables'] }); }
  });
  const toggleMut = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => apiFetch(`/api/pos/tables/${id}`, { method: 'PATCH', body: JSON.stringify({ isActive }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pos-tables'] })
  });
  const tables = query.data?.data ?? [];
  return (
    <div className="space-y-4">
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); createMut.mutate(); }} className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap gap-3 items-end">
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Code</label><input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="T01" className="w-28 rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase" /></div>
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Name</label><input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Table 1" className="w-48 rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Area</label><input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Terrace" className="w-40 rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Capacity</label><input type="number" min="1" max="100" value={capacity} onChange={(e) => setCapacity(e.target.value)} className="w-20 rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
        <button type="submit" disabled={createMut.isPending} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">Add Table</button>
        {createMut.isError && <span className="text-sm text-red-600">{(createMut.error as Error).message}</span>}
      </form>
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr><th className="px-4 py-3">Code</th><th className="px-4 py-3">Name</th><th className="px-4 py-3">Area</th><th className="px-4 py-3 text-right">Capacity</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Action</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {tables.map((t) => (
              <tr key={t.id}>
                <td className="px-4 py-2.5 font-mono text-xs">{t.code}</td>
                <td className="px-4 py-2.5">{t.name}</td>
                <td className="px-4 py-2.5 text-slate-600">{t.area ?? '—'}</td>
                <td className="px-4 py-2.5 text-right">{t.capacity}</td>
                <td className="px-4 py-2.5"><span className={`rounded-full px-2 py-0.5 text-xs ${t.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{t.isActive ? 'Active' : 'Inactive'}</span></td>
                <td className="px-4 py-2.5 text-right"><button onClick={() => toggleMut.mutate({ id: t.id, isActive: !t.isActive })} className="text-xs font-medium text-slate-600">{t.isActive ? 'Deactivate' : 'Activate'}</button></td>
              </tr>
            ))}
            {tables.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-sm text-slate-500">No tables yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CategoriesTab() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const query = useQuery({ queryKey: ['pos-menu-categories'], queryFn: () => apiFetch<{ data: MenuCategory[] }>('/api/pos/menu-categories') });
  const createMut = useMutation({
    mutationFn: () => apiFetch('/api/pos/menu-categories', { method: 'POST', body: JSON.stringify({ name, description: description.trim() || null }) }),
    onSuccess: () => { setName(''); setDescription(''); queryClient.invalidateQueries({ queryKey: ['pos-menu-categories'] }); }
  });
  const categories = query.data?.data ?? [];
  return (
    <div className="space-y-4">
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); createMut.mutate(); }} className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap gap-3 items-end">
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Name</label><input required value={name} onChange={(e) => setName(e.target.value)} className="w-56 rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Description</label><input value={description} onChange={(e) => setDescription(e.target.value)} className="w-72 rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
        <button type="submit" disabled={createMut.isPending} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">Add Category</button>
        {createMut.isError && <span className="text-sm text-red-600">{(createMut.error as Error).message}</span>}
      </form>
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Description</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {categories.map((c) => (
              <tr key={c.id}><td className="px-4 py-2.5 font-medium">{c.name}</td><td className="px-4 py-2.5 text-slate-600">{c.description ?? '—'}</td></tr>
            ))}
            {categories.length === 0 && <tr><td colSpan={2} className="px-4 py-6 text-center text-sm text-slate-500">No categories yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ItemsTab() {
  const queryClient = useQueryClient();
  const [productId, setProductId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [name, setName] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');

  const query = useQuery({ queryKey: ['pos-menu-items'], queryFn: () => apiFetch<{ data: MenuItem[] }>('/api/pos/menu-items') });
  const categoriesQuery = useQuery({ queryKey: ['pos-menu-categories'], queryFn: () => apiFetch<{ data: MenuCategory[] }>('/api/pos/menu-categories') });
  const productsQuery = useQuery({ queryKey: ['inventory-products'], queryFn: () => apiFetch<{ data: Product[] }>('/api/inventory/products') });

  const createMut = useMutation({
    mutationFn: () => apiFetch('/api/pos/menu-items', { method: 'POST', body: JSON.stringify({ productId, categoryId: categoryId || null, name: name.trim() || undefined, sellingPrice: sellingPrice ? Number(sellingPrice) : undefined }) }),
    onSuccess: () => { setProductId(''); setCategoryId(''); setName(''); setSellingPrice(''); queryClient.invalidateQueries({ queryKey: ['pos-menu-items'] }); }
  });
  const toggleMut = useMutation({
    mutationFn: ({ id, isAvailable }: { id: string; isAvailable: boolean }) => apiFetch(`/api/pos/menu-items/${id}`, { method: 'PATCH', body: JSON.stringify({ isAvailable }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pos-menu-items'] })
  });

  const items = query.data?.data ?? [];
  const categories = categoriesQuery.data?.data ?? [];
  const products = productsQuery.data?.data ?? [];

  return (
    <div className="space-y-4">
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); createMut.mutate(); }} className="rounded-xl border border-slate-200 bg-white p-4 grid gap-3 sm:grid-cols-5 items-end">
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Product</label><select required value={productId} onChange={(e) => setProductId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"><option value="">Select…</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}</select></div>
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Category</label><select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"><option value="">— None —</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Menu name (optional)</label><input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Selling price (optional)</label><input type="number" step="0.01" min="0" value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
        <button type="submit" disabled={createMut.isPending} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">Add Menu Item</button>
        {createMut.isError && <span className="text-sm text-red-600 sm:col-span-5">{(createMut.error as Error).message}</span>}
      </form>
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Product</th><th className="px-4 py-3">Category</th><th className="px-4 py-3 text-right">Price</th><th className="px-4 py-3">Available</th><th className="px-4 py-3 text-right">Action</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-2.5 font-medium">{m.name}</td>
                <td className="px-4 py-2.5 text-xs text-slate-600">{m.productName} ({m.productSku})</td>
                <td className="px-4 py-2.5 text-slate-600">{m.categoryName ?? '—'}</td>
                <td className="px-4 py-2.5 text-right">{m.sellingPrice.toLocaleString()}</td>
                <td className="px-4 py-2.5"><span className={`rounded-full px-2 py-0.5 text-xs ${m.isAvailable ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{m.isAvailable ? 'Available' : 'Unavailable'}</span></td>
                <td className="px-4 py-2.5 text-right"><button onClick={() => toggleMut.mutate({ id: m.id, isAvailable: !m.isAvailable })} className="text-xs font-medium text-slate-600">{m.isAvailable ? 'Mark unavailable' : 'Mark available'}</button></td>
              </tr>
            ))}
            {items.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-sm text-slate-500">No menu items yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}