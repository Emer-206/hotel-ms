import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, CheckCircle2, X, CalendarDays } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';

type Venue = { id: string; code: string; name: string; description: string | null; capacity: number | null; baseRate: number | null; isActive: boolean };
type BookingRow = {
  id: string; bookingNumber: string; venueId: string | null; venueName: string | null;
  guestName: string; guestPhone: string | null; eventType: string; eventDate: string;
  expectedGuests: number | null; status: string;
  quotedAmount: number; paidTotal: number; balanceDue: number; expensesTotal: number;
  createdAt: string; completedAt: string | null;
};
type Service = { id: string; description: string; quantity: number; unitPrice: number; amount: number; notes: string | null };
type Payment = { id: string; method: string; amount: number; isDeposit: boolean; reference: string | null; paidAt: string };
type Expense = { id: string; description: string; amount: number; paymentSource: string; reference: string | null; incurredAt: string };
type Detail = {
  booking: BookingRow & { guestEmail: string | null; startTime: string | null; endTime: string | null; notes: string | null; cancelledAt: string | null; cancelReason: string | null };
  services: Service[]; payments: Payment[]; expenses: Expense[];
};

export function EventsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('events.manage');
  const qc = useQueryClient();
  const [tab, setTab] = useState<'bookings' | 'venues'>('bookings');
  const [statusFilter, setStatusFilter] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const bookingsQuery = useQuery({
    queryKey: ['events-bookings', statusFilter],
    queryFn: () => apiFetch<{ data: BookingRow[] }>(`/api/events/bookings${statusFilter ? `?status=${statusFilter}` : ''}`)
  });
  const bookings = bookingsQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Events & Gardens</h1>
          <p className="text-sm text-slate-500 mt-1">Venues, event bookings, services, deposits and direct expenses.</p>
        </div>
        {canManage && tab === 'bookings' && (
          <button onClick={() => setShowNew(true)} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">
            <Plus className="h-4 w-4" /> New Booking
          </button>
        )}
      </div>

      <div className="flex gap-2 border-b border-slate-200">
        {(['bookings', 'venues'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 text-sm border-b-2 -mb-px capitalize ${tab === t ? 'border-slate-900 text-slate-900 font-medium' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{t}</button>
        ))}
      </div>

      {tab === 'venues' && <VenuesTab canManage={canManage} />}

      {tab === 'bookings' && (
        <>
          <div className="flex flex-wrap gap-2">
            {['', 'booked', 'completed', 'cancelled'].map((s) => (
              <button key={s || 'all'} onClick={() => setStatusFilter(s)} className={`rounded-lg px-3 py-1.5 text-xs capitalize ${statusFilter === s ? 'bg-slate-900 text-white' : 'border border-slate-300 text-slate-700'}`}>
                {s === '' ? 'All' : s}
              </button>
            ))}
          </div>
          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Booking #</th><th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Guest</th><th className="px-4 py-3">Venue</th>
                  <th className="px-4 py-3">Date</th><th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Quoted</th><th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Balance</th><th className="px-4 py-3 text-right">Expenses</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bookings.map((b) => (
                  <tr key={b.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setSelectedId(b.id)}>
                    <td className="px-4 py-2.5 font-mono text-xs">{b.bookingNumber}</td>
                    <td className="px-4 py-2.5 capitalize text-xs">{b.eventType}</td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900">{b.guestName}</div>
                      <div className="text-xs text-slate-500">{b.guestPhone ?? ''}</div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 text-xs">{b.venueName ?? '—'}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{new Date(b.eventDate).toLocaleDateString()}</td>
                    <td className="px-4 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-xs capitalize ${
                        b.status === 'booked' ? 'bg-blue-50 text-blue-700' :
                        b.status === 'completed' ? 'bg-emerald-50 text-emerald-700' :
                        'bg-red-50 text-red-700'}`}>{b.status}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right">{b.quotedAmount.toLocaleString()}</td>
                    <td className="px-4 py-2.5 text-right text-emerald-700">{b.paidTotal.toLocaleString()}</td>
                    <td className={`px-4 py-2.5 text-right font-medium ${b.balanceDue > 0 ? 'text-red-700' : 'text-slate-500'}`}>{b.balanceDue.toLocaleString()}</td>
                    <td className="px-4 py-2.5 text-right text-xs text-slate-500">{b.expensesTotal.toLocaleString()}</td>
                  </tr>
                ))}
                {bookings.length === 0 && <tr><td colSpan={10} className="px-4 py-8 text-center text-sm text-slate-500">No event bookings yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}

      {showNew && (
        <NewBookingModal
          onClose={() => setShowNew(false)}
          onCreated={(id) => { setShowNew(false); qc.invalidateQueries({ queryKey: ['events-bookings'] }); setSelectedId(id); }}
        />
      )}
      {selectedId && <BookingDetailModal id={selectedId} canManage={canManage} onClose={() => setSelectedId(null)} />}
    </div>
  );
}

function VenuesTab({ canManage }: { canManage: boolean }) {
  const qc = useQueryClient();
  const [code, setCode] = useState(''); const [name, setName] = useState('');
  const [capacity, setCapacity] = useState(''); const [baseRate, setBaseRate] = useState('');
  const [description, setDescription] = useState('');

  const q = useQuery({ queryKey: ['events-venues'], queryFn: () => apiFetch<{ data: Venue[] }>('/api/events/venues') });
  const mut = useMutation({
    mutationFn: () => apiFetch('/api/events/venues', {
      method: 'POST',
      body: JSON.stringify({
        code, name,
        capacity: capacity ? Number(capacity) : null,
        baseRate: baseRate ? Number(baseRate) : null,
        description: description.trim() || null
      })
    }),
    onSuccess: () => { setCode(''); setName(''); setCapacity(''); setBaseRate(''); setDescription(''); qc.invalidateQueries({ queryKey: ['events-venues'] }); }
  });
  const rows = q.data?.data ?? [];

  return (
    <div className="space-y-4">
      {canManage && (
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); mut.mutate(); }} className="rounded-xl border border-slate-200 bg-white p-4 grid gap-3 sm:grid-cols-6 items-end">
          <div><label className="block text-xs font-medium text-slate-600 mb-1">Code</label><input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="GARDEN1" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase" /></div>
          <div className="sm:col-span-2"><label className="block text-xs font-medium text-slate-600 mb-1">Name</label><input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Garden One" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
          <div><label className="block text-xs font-medium text-slate-600 mb-1">Capacity</label><input type="number" min="1" value={capacity} onChange={(e) => setCapacity(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
          <div><label className="block text-xs font-medium text-slate-600 mb-1">Base rate</label><input type="number" min="0" step="100" value={baseRate} onChange={(e) => setBaseRate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
          <button type="submit" disabled={mut.isPending} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">Add Venue</button>
          <div className="sm:col-span-6">
            <label className="block text-xs font-medium text-slate-600 mb-1">Description (optional)</label>
            <input value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            {mut.isError && <div className="text-sm text-red-600 mt-1">{(mut.error as Error).message}</div>}
          </div>
        </form>
      )}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr><th className="px-4 py-3">Code</th><th className="px-4 py-3">Name</th><th className="px-4 py-3 text-right">Capacity</th><th className="px-4 py-3 text-right">Base Rate</th><th className="px-4 py-3">Description</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((v) => (
              <tr key={v.id}>
                <td className="px-4 py-2.5 font-mono text-xs">{v.code}</td>
                <td className="px-4 py-2.5 font-medium">{v.name}</td>
                <td className="px-4 py-2.5 text-right">{v.capacity ?? '—'}</td>
                <td className="px-4 py-2.5 text-right">{v.baseRate != null ? v.baseRate.toLocaleString() : '—'}</td>
                <td className="px-4 py-2.5 text-slate-600 text-xs">{v.description ?? '—'}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-sm text-slate-500">No venues yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function NewBookingModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [venueId, setVenueId] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [eventType, setEventType] = useState('wedding');
  const [eventDate, setEventDate] = useState(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [expectedGuests, setExpectedGuests] = useState('');
  const [notes, setNotes] = useState('');

  const venuesQuery = useQuery({ queryKey: ['events-venues'], queryFn: () => apiFetch<{ data: Venue[] }>('/api/events/venues') });
  const venues = (venuesQuery.data?.data ?? []).filter((v) => v.isActive);

  const mut = useMutation({
    mutationFn: () => apiFetch<{ data: { id: string } }>('/api/events/bookings', {
      method: 'POST',
      body: JSON.stringify({
        venueId: venueId || null,
        guestName: guestName.trim(),
        guestPhone: guestPhone.trim() || null,
        eventType,
        eventDate: new Date(`${eventDate}T12:00:00.000Z`).toISOString(),
        startTime: startTime || null,
        endTime: endTime || null,
        expectedGuests: expectedGuests ? Number(expectedGuests) : null,
        notes: notes.trim() || null
      })
    }),
    onSuccess: (res) => onCreated(res.data.id)
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-start justify-center p-4 overflow-y-auto">
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); mut.mutate(); }} className="w-full max-w-2xl bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-4 my-8">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">New Event Booking</h2>
          <button type="button" onClick={onClose} className="text-sm text-slate-500">Close</button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Venue (optional)</label>
            <select value={venueId} onChange={(e) => setVenueId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="">— None —</option>
              {venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Event type</label>
            <select value={eventType} onChange={(e) => setEventType(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="wedding">Wedding</option>
              <option value="conference">Conference</option>
              <option value="birthday">Birthday</option>
              <option value="corporate">Corporate</option>
              <option value="other">Other</option>
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Guest name</label>
            <input required value={guestName} onChange={(e) => setGuestName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Guest phone</label>
            <input value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <div><label className="block text-xs font-medium text-slate-600 mb-1">Event date</label><input required type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
          <div><label className="block text-xs font-medium text-slate-600 mb-1">Start</label><input value={startTime} onChange={(e) => setStartTime(e.target.value)} placeholder="18:00" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
          <div><label className="block text-xs font-medium text-slate-600 mb-1">End</label><input value={endTime} onChange={(e) => setEndTime(e.target.value)} placeholder="23:00" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
          <div><label className="block text-xs font-medium text-slate-600 mb-1">Expected guests</label><input type="number" min="1" value={expectedGuests} onChange={(e) => setExpectedGuests(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>

        {mut.isError && <div className="text-sm text-red-600">{(mut.error as Error).message}</div>}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
          <button type="submit" disabled={mut.isPending || !guestName.trim()} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2 disabled:opacity-60">
            {mut.isPending ? 'Creating…' : 'Create Booking'}
          </button>
        </div>
      </form>
    </div>
  );
}

function BookingDetailModal({ id, canManage, onClose }: { id: string; canManage: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [svcDesc, setSvcDesc] = useState(''); const [svcQty, setSvcQty] = useState('1'); const [svcPrice, setSvcPrice] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'mtn' | 'airtel' | 'bank'>('cash');
  const [payAmt, setPayAmt] = useState(''); const [payRef, setPayRef] = useState('');
  const [expDesc, setExpDesc] = useState(''); const [expAmt, setExpAmt] = useState('');
  const [expSource, setExpSource] = useState<'cash_till' | 'cash_office' | 'bank' | 'credit'>('bank');
  const [expRef, setExpRef] = useState('');
  const [cancelReason, setCancelReason] = useState('');

  const q = useQuery({ queryKey: ['events-booking', id], queryFn: () => apiFetch<Detail>(`/api/events/bookings/${id}`) });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['events-booking', id] });
    qc.invalidateQueries({ queryKey: ['events-bookings'] });
    qc.invalidateQueries({ queryKey: ['acct-entries'] });
    qc.invalidateQueries({ queryKey: ['acct-trial'] });
  };

  const addSvcMut = useMutation({
    mutationFn: () => apiFetch(`/api/events/bookings/${id}/services`, {
      method: 'POST',
      body: JSON.stringify({ description: svcDesc.trim(), quantity: Number(svcQty) || 1, unitPrice: Number(svcPrice) || 0 })
    }),
    onSuccess: () => { setSvcDesc(''); setSvcQty('1'); setSvcPrice(''); refresh(); }
  });
  const delSvcMut = useMutation({
    mutationFn: (sid: string) => apiFetch(`/api/events/bookings/${id}/services/${sid}`, { method: 'DELETE' }),
    onSuccess: refresh
  });
  const addPayMut = useMutation({
    mutationFn: () => apiFetch(`/api/events/bookings/${id}/payments`, {
      method: 'POST',
      body: JSON.stringify({ method: payMethod, amount: Number(payAmt), reference: payRef.trim() || null })
    }),
    onSuccess: () => { setPayAmt(''); setPayRef(''); refresh(); }
  });
  const addExpMut = useMutation({
    mutationFn: () => apiFetch(`/api/events/bookings/${id}/expenses`, {
      method: 'POST',
      body: JSON.stringify({ description: expDesc.trim(), amount: Number(expAmt), paymentSource: expSource, reference: expRef.trim() || null })
    }),
    onSuccess: () => { setExpDesc(''); setExpAmt(''); setExpRef(''); refresh(); }
  });
  const completeMut = useMutation({
    mutationFn: () => apiFetch<{ data: { quoted: number; paid: number; balance: number; entry: { entryNumber: string } } }>(`/api/events/bookings/${id}/complete`, { method: 'POST' }),
    onSuccess: refresh
  });
  const cancelMut = useMutation({
    mutationFn: () => apiFetch(`/api/events/bookings/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason: cancelReason.trim() || null }) }),
    onSuccess: refresh
  });

  if (q.isLoading) return <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"><div className="bg-white rounded-2xl p-6 text-sm text-slate-500">Loading booking…</div></div>;
  if (q.isError || !q.data) return <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"><div className="bg-white rounded-2xl p-6 text-sm text-red-600">Unable to load booking.</div></div>;

  const { booking, services, payments, expenses } = q.data;
  const isBooked = booking.status === 'booked';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-start justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-4xl bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-5 my-8">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{booking.bookingNumber} — {booking.status}</h2>
            <div className="text-xs text-slate-500">
              {booking.guestName} · {booking.eventType} · {new Date(booking.eventDate).toLocaleDateString()}
              {booking.venueName ? ` · ${booking.venueName}` : ''}
            </div>
          </div>
          <button onClick={onClose} className="text-sm text-slate-500">Close</button>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">Quoted</div><div className="text-sm font-semibold">{booking.quotedAmount.toLocaleString()}</div></div>
          <div className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">Paid</div><div className="text-sm font-semibold text-emerald-700">{booking.paidTotal.toLocaleString()}</div></div>
          <div className={`rounded-lg border p-3 ${booking.balanceDue > 0 ? 'border-red-200 bg-red-50' : 'border-slate-200'}`}><div className="text-xs text-slate-500">Balance</div><div className="text-sm font-semibold">{booking.balanceDue.toLocaleString()}</div></div>
          <div className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">Expenses</div><div className="text-sm font-semibold text-slate-700">{booking.expensesTotal.toLocaleString()}</div></div>
        </div>

        <div className="flex flex-wrap gap-2">
          {isBooked && canManage && (
            <button onClick={() => completeMut.mutate()} disabled={completeMut.isPending || services.length === 0} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 text-white text-sm px-3 py-2 disabled:opacity-60">
              <CheckCircle2 className="h-4 w-4" /> {completeMut.isPending ? 'Completing…' : 'Complete Event (recognize revenue)'}
            </button>
          )}
          {isBooked && canManage && (
            <div className="inline-flex items-center gap-2">
              <input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Cancel reason" className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
              <button onClick={() => cancelMut.mutate()} disabled={cancelMut.isPending || booking.paidTotal > 0} className="inline-flex items-center gap-1 rounded-lg border border-red-300 text-red-700 text-sm px-3 py-2 disabled:opacity-50">
                <X className="h-3.5 w-3.5" /> Cancel
              </button>
            </div>
          )}
        </div>

        {(completeMut.isError || cancelMut.isError || addSvcMut.isError || addPayMut.isError || addExpMut.isError) && (
          <div className="text-sm text-red-600">{((completeMut.error || cancelMut.error || addSvcMut.error || addPayMut.error || addExpMut.error) as Error).message}</div>
        )}
        {completeMut.isSuccess && completeMut.data && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            Revenue recognized: {completeMut.data.data.quoted.toLocaleString()} UGX (deposits applied {completeMut.data.data.paid.toLocaleString()}, balance due {Math.max(0, completeMut.data.data.balance).toLocaleString()}) · JE {completeMut.data.data.entry.entryNumber}
          </div>
        )}

        {/* Services */}
        <div>
          <h3 className="text-sm font-semibold text-slate-900 mb-2">Services</h3>
          {services.length > 0 && (
            <table className="w-full text-sm border border-slate-200 rounded overflow-hidden mb-2">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2 text-left">Description</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2 text-right">Unit</th><th className="px-3 py-2 text-right">Amount</th><th className="px-3 py-2"></th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {services.map((s) => (
                  <tr key={s.id}>
                    <td className="px-3 py-2">{s.description}</td>
                    <td className="px-3 py-2 text-right">{s.quantity}</td>
                    <td className="px-3 py-2 text-right">{s.unitPrice.toLocaleString()}</td>
                    <td className="px-3 py-2 text-right font-medium">{s.amount.toLocaleString()}</td>
                    <td className="px-3 py-2 text-right">
                      {isBooked && canManage && (
                        <button onClick={() => delSvcMut.mutate(s.id)} className="text-xs text-red-600 inline-flex items-center gap-1"><Trash2 className="h-3 w-3" /></button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {isBooked && canManage && (
            <div className="rounded-lg border border-slate-200 p-3 grid gap-2 sm:grid-cols-[2fr_1fr_1fr_auto] items-end">
              <input value={svcDesc} onChange={(e) => setSvcDesc(e.target.value)} placeholder="e.g. Venue hire / Catering / Decor" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input type="number" min="0.001" step="0.001" value={svcQty} onChange={(e) => setSvcQty(e.target.value)} placeholder="Qty" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input type="number" min="0" step="100" value={svcPrice} onChange={(e) => setSvcPrice(e.target.value)} placeholder="Unit price" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <button onClick={() => addSvcMut.mutate()} disabled={addSvcMut.isPending || !svcDesc.trim() || Number(svcPrice) <= 0} className="rounded-lg bg-slate-900 text-white text-sm px-3 py-2 disabled:opacity-60">{addSvcMut.isPending ? 'Adding…' : 'Add Service'}</button>
            </div>
          )}
        </div>

        {/* Payments */}
        <div>
          <h3 className="text-sm font-semibold text-slate-900 mb-2">Payments</h3>
          {payments.length > 0 && (
            <div className="space-y-1 mb-2">
              {payments.map((p) => (
                <div key={p.id} className="flex items-center justify-between text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded px-2 py-1">
                  <span className="capitalize">{p.method}{p.isDeposit ? ' (deposit)' : ' (settlement)'}{p.reference ? ` · ${p.reference}` : ''}</span>
                  <span>{p.amount.toLocaleString()} · {new Date(p.paidAt).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
          {canManage && booking.status !== 'cancelled' && (
            <div className="rounded-lg border border-slate-200 p-3 grid gap-2 sm:grid-cols-[1fr_1fr_2fr_auto] items-end">
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as any)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                <option value="cash">Cash</option><option value="mtn">MTN</option><option value="airtel">Airtel</option><option value="bank">Bank</option>
              </select>
              <input type="number" min="0" step="100" value={payAmt} onChange={(e) => setPayAmt(e.target.value)} placeholder="Amount" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Reference" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <button onClick={() => addPayMut.mutate()} disabled={addPayMut.isPending || !payAmt || Number(payAmt) <= 0} className="rounded-lg bg-slate-900 text-white text-sm px-3 py-2 disabled:opacity-60">{addPayMut.isPending ? 'Recording…' : 'Add Payment'}</button>
              <div className="sm:col-span-4 text-xs text-slate-500">{isBooked ? 'Recorded as deposit → 2100' : 'Settlement → 1100'}</div>
            </div>
          )}
        </div>

        {/* Expenses */}
        <div>
          <h3 className="text-sm font-semibold text-slate-900 mb-2">Direct Expenses</h3>
          {expenses.length > 0 && (
            <div className="space-y-1 mb-2">
              {expenses.map((e) => (
                <div key={e.id} className="flex items-center justify-between text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded px-2 py-1">
                  <span>{e.description} <span className="text-slate-500">· {e.paymentSource.replace(/_/g, ' ')}{e.reference ? ` · ${e.reference}` : ''}</span></span>
                  <span>{e.amount.toLocaleString()} · {new Date(e.incurredAt).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
          {canManage && booking.status !== 'cancelled' && (
            <div className="rounded-lg border border-slate-200 p-3 grid gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] items-end">
              <input value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="Description" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input type="number" min="0" step="100" value={expAmt} onChange={(e) => setExpAmt(e.target.value)} placeholder="Amount" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <select value={expSource} onChange={(e) => setExpSource(e.target.value as any)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                <option value="bank">Bank (1030)</option>
                <option value="cash_office">Office cash (1005)</option>
                <option value="cash_till">Till cash (1000, needs open till)</option>
                <option value="credit">Credit (2000)</option>
              </select>
              <input value={expRef} onChange={(e) => setExpRef(e.target.value)} placeholder="Ref" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <button onClick={() => addExpMut.mutate()} disabled={addExpMut.isPending || !expDesc.trim() || Number(expAmt) <= 0} className="rounded-lg bg-slate-900 text-white text-sm px-3 py-2 disabled:opacity-60">{addExpMut.isPending ? 'Recording…' : 'Add Expense'}</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}