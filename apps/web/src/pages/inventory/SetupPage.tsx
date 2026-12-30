import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';

type Unit = { id: string; code: string; name: string; isActive: boolean };
type Conversion = { id: string; fromUnitId: string; toUnitId: string; factor: number; fromUnitCode: string; fromUnitName: string; toUnitCode: string; toUnitName: string };
type Category = { id: string; name: string; description: string | null; isActive: boolean };
type Location = { id: string; code: string; name: string; departmentName: string | null; isActive: boolean };
type Supplier = { id: string; name: string; contactPerson: string | null; phone: string | null; email: string | null; isActive: boolean };
type Department = { id: string; name: string };

export function SetupPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'units' | 'conversions' | 'categories' | 'locations' | 'suppliers'>('units');

  const unitsQuery = useQuery({ queryKey: ['inventory-units'], queryFn: () => apiFetch<{ data: Unit[] }>('/api/inventory/units') });
  const conversionsQuery = useQuery({ queryKey: ['inventory-conversions'], queryFn: () => apiFetch<{ data: Conversion[] }>('/api/inventory/unit-conversions') });
  const categoriesQuery = useQuery({ queryKey: ['inventory-categories'], queryFn: () => apiFetch<{ data: Category[] }>('/api/inventory/categories') });
  const locationsQuery = useQuery({ queryKey: ['inventory-locations'], queryFn: () => apiFetch<{ data: Location[] }>('/api/inventory/locations') });
  const suppliersQuery = useQuery({ queryKey: ['inventory-suppliers'], queryFn: () => apiFetch<{ data: Supplier[] }>('/api/inventory/suppliers') });
  const departmentsQuery = useQuery({ queryKey: ['departments'], queryFn: () => apiFetch<{ data: Department[] }>('/api/departments') });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Inventory Setup</h1>
        <p className="text-sm text-slate-500 mt-1">Units, conversions, categories, stock locations and suppliers.</p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200">
        {(['units', 'conversions', 'categories', 'locations', 'suppliers'] as const).map((t) => (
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

      {tab === 'units' && <UnitsTab units={unitsQuery.data?.data ?? []} onChanged={() => queryClient.invalidateQueries({ queryKey: ['inventory-units'] })} />}
      {tab === 'conversions' && (
        <ConversionsTab
          units={unitsQuery.data?.data ?? []}
          conversions={conversionsQuery.data?.data ?? []}
          onChanged={() => queryClient.invalidateQueries({ queryKey: ['inventory-conversions'] })}
        />
      )}
      {tab === 'categories' && (
        <CategoriesTab categories={categoriesQuery.data?.data ?? []} onChanged={() => queryClient.invalidateQueries({ queryKey: ['inventory-categories'] })} />
      )}
      {tab === 'locations' && (
        <LocationsTab
          locations={locationsQuery.data?.data ?? []}
          departments={departmentsQuery.data?.data ?? []}
          onChanged={() => queryClient.invalidateQueries({ queryKey: ['inventory-locations'] })}
        />
      )}
      {tab === 'suppliers' && (
        <SuppliersTab suppliers={suppliersQuery.data?.data ?? []} onChanged={() => queryClient.invalidateQueries({ queryKey: ['inventory-suppliers'] })} />
      )}
    </div>
  );
}

function UnitsTab({ units, onChanged }: { units: Unit[]; onChanged: () => void }) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const createMut = useMutation({
    mutationFn: () => apiFetch('/api/inventory/units', { method: 'POST', body: JSON.stringify({ code, name }) }),
    onSuccess: () => {
      setCode('');
      setName('');
      onChanged();
    }
  });
  const toggleMut = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiFetch(`/api/inventory/units/${id}`, { method: 'PATCH', body: JSON.stringify({ isActive }) }),
    onSuccess: onChanged
  });

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          createMut.mutate();
        }}
        className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap gap-3 items-end"
      >
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Code</label>
          <input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="BTL" className="w-32 rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Name</label>
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Bottles" className="w-64 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <button type="submit" disabled={createMut.isPending} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">Add Unit</button>
        {createMut.isError && <span className="text-sm text-red-600">{(createMut.error as Error).message}</span>}
      </form>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {units.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-2.5 font-mono text-xs">{u.code}</td>
                <td className="px-4 py-2.5">{u.name}</td>
                <td className="px-4 py-2.5">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${u.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                    {u.isActive ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right">
                  <button onClick={() => toggleMut.mutate({ id: u.id, isActive: !u.isActive })} className="text-xs font-medium text-slate-600 hover:text-slate-900">
                    {u.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ConversionsTab({ units, conversions, onChanged }: { units: Unit[]; conversions: Conversion[]; onChanged: () => void }) {
  const [fromUnitId, setFromUnitId] = useState('');
  const [toUnitId, setToUnitId] = useState('');
  const [factor, setFactor] = useState('1');

  const createMut = useMutation({
    mutationFn: () => apiFetch('/api/inventory/unit-conversions', { method: 'POST', body: JSON.stringify({ fromUnitId, toUnitId, factor: Number(factor) }) }),
    onSuccess: () => {
      setFromUnitId('');
      setToUnitId('');
      setFactor('1');
      onChanged();
    }
  });
  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/inventory/unit-conversions/${id}`, { method: 'DELETE' }),
    onSuccess: onChanged
  });

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          createMut.mutate();
        }}
        className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap gap-3 items-end"
      >
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">1 × From unit</label>
          <select required value={fromUnitId} onChange={(e) => setFromUnitId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
            <option value="">Select…</option>
            {units.map((u) => <option key={u.id} value={u.id}>{u.code} — {u.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Equals factor × To unit</label>
          <select required value={toUnitId} onChange={(e) => setToUnitId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
            <option value="">Select…</option>
            {units.map((u) => <option key={u.id} value={u.id}>{u.code} — {u.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Factor</label>
          <input required type="number" step="0.0001" min="0.0001" value={factor} onChange={(e) => setFactor(e.target.value)} className="w-28 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <button type="submit" className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">Add Conversion</button>
        {createMut.isError && <span className="text-sm text-red-600">{(createMut.error as Error).message}</span>}
      </form>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">From</th>
              <th className="px-4 py-3">To</th>
              <th className="px-4 py-3 text-right">Factor</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {conversions.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-2.5">1 {c.fromUnitCode} ({c.fromUnitName})</td>
                <td className="px-4 py-2.5">{c.toUnitCode} ({c.toUnitName})</td>
                <td className="px-4 py-2.5 text-right font-medium">{c.factor}</td>
                <td className="px-4 py-2.5 text-right">
                  <button onClick={() => deleteMut.mutate(c.id)} className="inline-flex items-center gap-1 text-xs text-red-600">
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </td>
              </tr>
            ))}
            {conversions.length === 0 && (
              <tr><td colSpan={4} className="px-4 py-6 text-center text-sm text-slate-500">No conversions configured.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CategoriesTab({ categories, onChanged }: { categories: Category[]; onChanged: () => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const createMut = useMutation({
    mutationFn: () => apiFetch('/api/inventory/categories', { method: 'POST', body: JSON.stringify({ name, description: description.trim() || null }) }),
    onSuccess: () => {
      setName('');
      setDescription('');
      onChanged();
    }
  });
  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/inventory/categories/${id}`, { method: 'DELETE' }),
    onSuccess: onChanged
  });

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          createMut.mutate();
        }}
        className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap gap-3 items-end"
      >
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Name</label>
          <input required value={name} onChange={(e) => setName(e.target.value)} className="w-64 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
          <input value={description} onChange={(e) => setDescription(e.target.value)} className="w-72 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <button type="submit" className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">Add Category</button>
        {createMut.isError && <span className="text-sm text-red-600">{(createMut.error as Error).message}</span>}
      </form>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Description</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {categories.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-2.5 font-medium">{c.name}</td>
                <td className="px-4 py-2.5 text-slate-600">{c.description ?? '—'}</td>
                <td className="px-4 py-2.5 text-right">
                  <button onClick={() => deleteMut.mutate(c.id)} className="inline-flex items-center gap-1 text-xs text-red-600">
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </td>
              </tr>
            ))}
            {categories.length === 0 && (
              <tr><td colSpan={3} className="px-4 py-6 text-center text-sm text-slate-500">No categories yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function LocationsTab({ locations, departments, onChanged }: { locations: Location[]; departments: Department[]; onChanged: () => void }) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const createMut = useMutation({
    mutationFn: () => apiFetch('/api/inventory/locations', { method: 'POST', body: JSON.stringify({ code, name, departmentId: departmentId || null }) }),
    onSuccess: () => {
      setCode('');
      setName('');
      setDepartmentId('');
      onChanged();
    }
  });
  const toggleMut = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiFetch(`/api/inventory/locations/${id}`, { method: 'PATCH', body: JSON.stringify({ isActive }) }),
    onSuccess: onChanged
  });

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          createMut.mutate();
        }}
        className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap gap-3 items-end"
      >
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Code</label>
          <input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="BAR_STORE" className="w-48 rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Name</label>
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Bar Store" className="w-64 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Department (optional)</label>
          <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
            <option value="">— None —</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <button type="submit" className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">Add Location</button>
        {createMut.isError && <span className="text-sm text-red-600">{(createMut.error as Error).message}</span>}
      </form>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Department</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {locations.map((l) => (
              <tr key={l.id}>
                <td className="px-4 py-2.5 font-mono text-xs">{l.code}</td>
                <td className="px-4 py-2.5">{l.name}</td>
                <td className="px-4 py-2.5 text-slate-600">{l.departmentName ?? '—'}</td>
                <td className="px-4 py-2.5">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${l.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                    {l.isActive ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right">
                  <button onClick={() => toggleMut.mutate({ id: l.id, isActive: !l.isActive })} className="text-xs font-medium text-slate-600">
                    {l.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SuppliersTab({ suppliers, onChanged }: { suppliers: Supplier[]; onChanged: () => void }) {
  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/inventory/suppliers', {
        method: 'POST',
        body: JSON.stringify({
          name,
          contactPerson: contactPerson.trim() || null,
          phone: phone.trim() || null,
          email: email.trim() || null
        })
      }),
    onSuccess: () => {
      setName('');
      setContactPerson('');
      setPhone('');
      setEmail('');
      onChanged();
    }
  });
  const toggleMut = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiFetch(`/api/inventory/suppliers/${id}`, { method: 'PATCH', body: JSON.stringify({ isActive }) }),
    onSuccess: onChanged
  });

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          createMut.mutate();
        }}
        className="rounded-xl border border-slate-200 bg-white p-4 grid gap-3 sm:grid-cols-5 items-end"
      >
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Name</label>
          <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Contact person</label>
          <input value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Phone</label>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <button type="submit" className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">Add Supplier</button>
        {createMut.isError && <span className="text-sm text-red-600 sm:col-span-5">{(createMut.error as Error).message}</span>}
      </form>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Contact</th>
              <th className="px-4 py-3">Phone</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {suppliers.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-2.5 font-medium">{s.name}</td>
                <td className="px-4 py-2.5 text-slate-600">{s.contactPerson ?? '—'}</td>
                <td className="px-4 py-2.5 text-slate-600">{s.phone ?? '—'}</td>
                <td className="px-4 py-2.5 text-slate-600">{s.email ?? '—'}</td>
                <td className="px-4 py-2.5">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${s.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                    {s.isActive ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right">
                  <button onClick={() => toggleMut.mutate({ id: s.id, isActive: !s.isActive })} className="text-xs font-medium text-slate-600">
                    {s.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}