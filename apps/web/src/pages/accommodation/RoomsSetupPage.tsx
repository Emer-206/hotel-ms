import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';

type Building = { id: string; code: string; name: string; isActive: boolean };
type Floor = { id: string; buildingId: string; buildingName: string; level: number; name: string; isActive: boolean };
type Category = { id: string; code: string; name: string; baseRate: number; description: string | null; isActive: boolean };
type Room = { id: string; buildingId: string; floorId: string; categoryId: string; buildingName: string; floorName: string; categoryName: string; roomNumber: string; status: string; effectiveRate: number; isActive: boolean };

export function RoomsSetupPage() {
  const [tab, setTab] = useState<'buildings' | 'floors' | 'categories' | 'rooms'>('buildings');
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Rooms Setup</h1>
        <p className="text-sm text-slate-500 mt-1">Buildings, floors, room categories and rooms.</p>
      </div>
      <div className="flex gap-2 border-b border-slate-200">
        {(['buildings', 'floors', 'categories', 'rooms'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 text-sm border-b-2 -mb-px capitalize ${tab === t ? 'border-slate-900 text-slate-900 font-medium' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{t}</button>
        ))}
      </div>
      {tab === 'buildings' && <BuildingsTab />}
      {tab === 'floors' && <FloorsTab />}
      {tab === 'categories' && <CategoriesTab />}
      {tab === 'rooms' && <RoomsTab />}
    </div>
  );
}

function BuildingsTab() {
  const qc = useQueryClient();
  const [code, setCode] = useState(''); const [name, setName] = useState('');
  const q = useQuery({ queryKey: ['acc-buildings'], queryFn: () => apiFetch<{ data: Building[] }>('/api/accommodation/buildings') });
  const mut = useMutation({
    mutationFn: () => apiFetch('/api/accommodation/buildings', { method: 'POST', body: JSON.stringify({ code, name }) }),
    onSuccess: () => { setCode(''); setName(''); qc.invalidateQueries({ queryKey: ['acc-buildings'] }); }
  });
  const rows = q.data?.data ?? [];
  return (
    <div className="space-y-4">
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); mut.mutate(); }} className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap gap-3 items-end">
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Code</label><input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className="w-32 rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase" /></div>
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Name</label><input required value={name} onChange={(e) => setName(e.target.value)} className="w-64 rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
        <button type="submit" disabled={mut.isPending} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">Add Building</button>
        {mut.isError && <span className="text-sm text-red-600">{(mut.error as Error).message}</span>}
      </form>
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Code</th><th className="px-4 py-3">Name</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((b) => <tr key={b.id}><td className="px-4 py-2.5 font-mono text-xs">{b.code}</td><td className="px-4 py-2.5">{b.name}</td></tr>)}
            {rows.length === 0 && <tr><td colSpan={2} className="px-4 py-6 text-center text-sm text-slate-500">No buildings yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function FloorsTab() {
  const qc = useQueryClient();
  const [buildingId, setBuildingId] = useState(''); const [level, setLevel] = useState('1'); const [name, setName] = useState('');
  const bq = useQuery({ queryKey: ['acc-buildings'], queryFn: () => apiFetch<{ data: Building[] }>('/api/accommodation/buildings') });
  const q = useQuery({ queryKey: ['acc-floors'], queryFn: () => apiFetch<{ data: Floor[] }>('/api/accommodation/floors') });
  const mut = useMutation({
    mutationFn: () => apiFetch('/api/accommodation/floors', { method: 'POST', body: JSON.stringify({ buildingId, level: Number(level), name }) }),
    onSuccess: () => { setLevel('1'); setName(''); qc.invalidateQueries({ queryKey: ['acc-floors'] }); }
  });
  const buildings = bq.data?.data ?? [];
  const rows = q.data?.data ?? [];
  return (
    <div className="space-y-4">
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); mut.mutate(); }} className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap gap-3 items-end">
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Building</label><select required value={buildingId} onChange={(e) => setBuildingId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"><option value="">Select…</option>{buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Level</label><input type="number" required value={level} onChange={(e) => setLevel(e.target.value)} className="w-20 rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Name</label><input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Second Floor" className="w-56 rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
        <button type="submit" disabled={mut.isPending} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">Add Floor</button>
        {mut.isError && <span className="text-sm text-red-600">{(mut.error as Error).message}</span>}
      </form>
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Building</th><th className="px-4 py-3 text-right">Level</th><th className="px-4 py-3">Name</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((f) => <tr key={f.id}><td className="px-4 py-2.5">{f.buildingName}</td><td className="px-4 py-2.5 text-right">{f.level}</td><td className="px-4 py-2.5">{f.name}</td></tr>)}
            {rows.length === 0 && <tr><td colSpan={3} className="px-4 py-6 text-center text-sm text-slate-500">No floors yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CategoriesTab() {
  const qc = useQueryClient();
  const [code, setCode] = useState(''); const [name, setName] = useState(''); const [baseRate, setBaseRate] = useState('0'); const [description, setDescription] = useState('');
  const q = useQuery({ queryKey: ['acc-categories'], queryFn: () => apiFetch<{ data: Category[] }>('/api/accommodation/room-categories') });
  const mut = useMutation({
    mutationFn: () => apiFetch('/api/accommodation/room-categories', { method: 'POST', body: JSON.stringify({ code, name, baseRate: Number(baseRate) || 0, description: description.trim() || null }) }),
    onSuccess: () => { setCode(''); setName(''); setBaseRate('0'); setDescription(''); qc.invalidateQueries({ queryKey: ['acc-categories'] }); }
  });
  const rows = q.data?.data ?? [];
  return (
    <div className="space-y-4">
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); mut.mutate(); }} className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap gap-3 items-end">
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Code</label><input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className="w-24 rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase" /></div>
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Name</label><input required value={name} onChange={(e) => setName(e.target.value)} className="w-48 rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Base rate (UGX/night)</label><input type="number" min="0" step="100" required value={baseRate} onChange={(e) => setBaseRate(e.target.value)} className="w-40 rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Description</label><input value={description} onChange={(e) => setDescription(e.target.value)} className="w-56 rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
        <button type="submit" disabled={mut.isPending} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">Add Category</button>
        {mut.isError && <span className="text-sm text-red-600">{(mut.error as Error).message}</span>}
      </form>
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Code</th><th className="px-4 py-3">Name</th><th className="px-4 py-3 text-right">Base Rate</th><th className="px-4 py-3">Description</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((c) => <tr key={c.id}><td className="px-4 py-2.5 font-mono text-xs">{c.code}</td><td className="px-4 py-2.5">{c.name}</td><td className="px-4 py-2.5 text-right">{c.baseRate.toLocaleString()}</td><td className="px-4 py-2.5 text-slate-600">{c.description ?? '—'}</td></tr>)}
            {rows.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-center text-sm text-slate-500">No categories yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RoomsTab() {
  const qc = useQueryClient();
  const [buildingId, setBuildingId] = useState(''); const [floorId, setFloorId] = useState(''); const [categoryId, setCategoryId] = useState('');
  const [roomNumber, setRoomNumber] = useState(''); const [rateOverride, setRateOverride] = useState('');

  const bq = useQuery({ queryKey: ['acc-buildings'], queryFn: () => apiFetch<{ data: Building[] }>('/api/accommodation/buildings') });
  const fq = useQuery({ queryKey: ['acc-floors'], queryFn: () => apiFetch<{ data: Floor[] }>('/api/accommodation/floors') });
  const cq = useQuery({ queryKey: ['acc-categories'], queryFn: () => apiFetch<{ data: Category[] }>('/api/accommodation/room-categories') });
  const rq = useQuery({ queryKey: ['acc-rooms'], queryFn: () => apiFetch<{ data: Room[] }>('/api/accommodation/rooms') });

  const mut = useMutation({
    mutationFn: () => apiFetch('/api/accommodation/rooms', {
      method: 'POST',
      body: JSON.stringify({ buildingId, floorId, categoryId, roomNumber, rateOverride: rateOverride ? Number(rateOverride) : null })
    }),
    onSuccess: () => { setRoomNumber(''); setRateOverride(''); qc.invalidateQueries({ queryKey: ['acc-rooms'] }); }
  });
  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => apiFetch(`/api/accommodation/rooms/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['acc-rooms'] })
  });

  const buildings = bq.data?.data ?? [];
  const floors = (fq.data?.data ?? []).filter((f) => !buildingId || f.buildingId === buildingId);
  const categories = cq.data?.data ?? [];
  const rooms = rq.data?.data ?? [];

  return (
    <div className="space-y-4">
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); mut.mutate(); }} className="rounded-xl border border-slate-200 bg-white p-4 grid gap-3 sm:grid-cols-6 items-end">
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Building</label><select required value={buildingId} onChange={(e) => { setBuildingId(e.target.value); setFloorId(''); }} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"><option value="">Select…</option>{buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Floor</label><select required value={floorId} onChange={(e) => setFloorId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"><option value="">Select…</option>{floors.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></div>
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Category</label><select required value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"><option value="">Select…</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Room #</label><input required value={roomNumber} onChange={(e) => setRoomNumber(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
        <div><label className="block text-xs font-medium text-slate-600 mb-1">Rate override</label><input type="number" min="0" step="100" value={rateOverride} onChange={(e) => setRateOverride(e.target.value)} placeholder="optional" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
        <button type="submit" disabled={mut.isPending} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">Add Room</button>
        {mut.isError && <span className="text-sm text-red-600 sm:col-span-6">{(mut.error as Error).message}</span>}
      </form>

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr><th className="px-4 py-3">Room</th><th className="px-4 py-3">Building / Floor</th><th className="px-4 py-3">Category</th><th className="px-4 py-3 text-right">Rate</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Set Status</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rooms.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-2.5 font-mono font-medium">{r.roomNumber}</td>
                <td className="px-4 py-2.5 text-slate-600 text-xs">{r.buildingName} · {r.floorName}</td>
                <td className="px-4 py-2.5">{r.categoryName}</td>
                <td className="px-4 py-2.5 text-right">{r.effectiveRate.toLocaleString()}</td>
                <td className="px-4 py-2.5">
                  <span className={`rounded-full px-2 py-0.5 text-xs capitalize ${
                    r.status === 'available' ? 'bg-emerald-50 text-emerald-700' :
                    r.status === 'occupied' ? 'bg-blue-50 text-blue-700' :
                    r.status === 'maintenance' ? 'bg-amber-50 text-amber-700' :
                    'bg-slate-100 text-slate-600'}`}>{r.status}</span>
                </td>
                <td className="px-4 py-2.5 text-right">
                  <select value={r.status} onChange={(e) => statusMut.mutate({ id: r.id, status: e.target.value })} disabled={r.status === 'occupied'} className="rounded border border-slate-300 px-2 py-1 text-xs bg-white disabled:opacity-50">
                    <option value="available">available</option>
                    <option value="cleaning">cleaning</option>
                    <option value="maintenance">maintenance</option>
                  </select>
                </td>
              </tr>
            ))}
            {rooms.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-sm text-slate-500">No rooms yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}