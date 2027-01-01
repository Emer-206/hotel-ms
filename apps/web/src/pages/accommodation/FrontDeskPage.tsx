import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, X, BedDouble, UserPlus, LogIn, LogOut, Ban, Receipt } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';

type ReservationRow = {
  id: string; reservationNumber: string; guestId: string; guestName: string; guestPhone: string | null;
  status: string; checkInDate: string; checkOutDate: string;
  roomTotal: number; chargesTotal: number; paidTotal: number; balanceDue: number; createdAt: string;
};
type Room = {
  id: string; roomNumber: string; categoryName: string; categoryId: string; buildingName: string;
  floorName: string; status: string; effectiveRate: number; baseRate: number; isActive: boolean;
};
type Guest = { id: string; firstName: string; lastName: string; phone: string | null; email: string | null };
type Detail = {
  reservation: ReservationRow & { guestEmail: string | null; adults: number; children: number; notes: string | null; depositTotal: number };
  rooms: { id: string; roomId: string; roomNumber: string; categoryName: string | null; nightlyRate: number; nights: number; lineTotal: number }[];
  folio: { id: string; status: string; totalCharges: number; totalPayments: number; balanceDue: number; openedAt: string; closedAt: string | null } | null;
  charges: { id: string; chargeType: string; description: string; quantity: number; unitPrice: number; amount: number; chargeDate: string }[];
  payments: { id: string; method: string; amount: number; isDeposit: boolean; reference: string | null; paidAt: string }[];
};

export function FrontDeskPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showCalendar, setShowCalendar] = useState(false);

  const resQuery = useQuery({
    queryKey: ['acc-reservations', statusFilter],
    queryFn: () => apiFetch<{ data: ReservationRow[] }>(`/api/accommodation/reservations${statusFilter ? `?status=${statusFilter}` : ''}`)
  });
  const rows = resQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Front Desk & Reservations</h1>
          <p className="text-sm text-slate-500 mt-1">Bookings, check-in, folio charges, deposits and check-out.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setShowCalendar((v) => !v)} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-medium px-4 py-2">
            {showCalendar ? 'List View' : 'Calendar View'}
          </button>
          <button onClick={() => setShowNew(true)} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">
            <Plus className="h-4 w-4" /> New Reservation
          </button>
        </div>
      </div>

      {showCalendar && <RoomCalendar />}
      <div className={showCalendar ? 'hidden' : ''}>
      <div className="flex flex-wrap gap-2">
        {['', 'booked', 'checked_in', 'checked_out', 'cancelled'].map((s) => (
          <button key={s || 'all'} onClick={() => setStatusFilter(s)} className={`rounded-lg px-3 py-1.5 text-xs capitalize ${statusFilter === s ? 'bg-slate-900 text-white' : 'border border-slate-300 text-slate-700'}`}>
            {s === '' ? 'All' : s.replace(/_/g, ' ')}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Res #</th><th className="px-4 py-3">Guest</th><th className="px-4 py-3">Check-in</th>
              <th className="px-4 py-3">Check-out</th><th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Room Total</th><th className="px-4 py-3 text-right">Charges</th>
              <th className="px-4 py-3 text-right">Paid</th><th className="px-4 py-3 text-right">Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setSelectedId(r.id)}>
                <td className="px-4 py-2.5 font-mono text-xs">{r.reservationNumber}</td>
                <td className="px-4 py-2.5">
                  <div className="font-medium text-slate-900">{r.guestName}</div>
                  <div className="text-xs text-slate-500">{r.guestPhone ?? ''}</div>
                </td>
                <td className="px-4 py-2.5 text-xs text-slate-600">{new Date(r.checkInDate).toLocaleDateString()}</td>
                <td className="px-4 py-2.5 text-xs text-slate-600">{new Date(r.checkOutDate).toLocaleDateString()}</td>
                <td className="px-4 py-2.5">
                  <span className={`rounded-full px-2 py-0.5 text-xs capitalize ${
                    r.status === 'checked_in' ? 'bg-emerald-50 text-emerald-700' :
                    r.status === 'booked' ? 'bg-blue-50 text-blue-700' :
                    r.status === 'cancelled' ? 'bg-red-50 text-red-700' :
                    'bg-slate-100 text-slate-600'}`}>{r.status.replace(/_/g, ' ')}</span>
                </td>
                <td className="px-4 py-2.5 text-right">{r.roomTotal.toLocaleString()}</td>
                <td className="px-4 py-2.5 text-right">{r.chargesTotal.toLocaleString()}</td>
                <td className="px-4 py-2.5 text-right text-emerald-700">{r.paidTotal.toLocaleString()}</td>
                <td className={`px-4 py-2.5 text-right font-medium ${r.balanceDue > 0 ? 'text-red-700' : 'text-slate-500'}`}>{r.balanceDue.toLocaleString()}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={9} className="px-4 py-8 text-center text-sm text-slate-500">No reservations yet.</td></tr>}
          </tbody>
        </table>
      </div>
      </div>

      {showNew && (
        <NewReservationModal
          onClose={() => setShowNew(false)}
          onCreated={(id) => {
            setShowNew(false);
            queryClient.invalidateQueries({ queryKey: ['acc-reservations'] });
            setSelectedId(id);
          }}
        />
      )}
      {selectedId && (
        <ReservationDetailModal id={selectedId} onClose={() => setSelectedId(null)} />
      )}
    </div>
  );
}

function NewReservationModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [search, setSearch] = useState('');
  const [guestId, setGuestId] = useState('');
  const [showGuestForm, setShowGuestForm] = useState(false);
  const [gFirst, setGFirst] = useState('');
  const [gLast, setGLast] = useState('');
  const [gPhone, setGPhone] = useState('');
  const [checkIn, setCheckIn] = useState(new Date().toISOString().slice(0, 10));
  const [checkOut, setCheckOut] = useState(new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  const [adults, setAdults] = useState('1');
  const [children, setChildren] = useState('0');
  const [notes, setNotes] = useState('');
  const [roomIds, setRoomIds] = useState<string[]>([]);

  const guestsQuery = useQuery({ queryKey: ['acc-guests'], queryFn: () => apiFetch<{ data: Guest[] }>('/api/accommodation/guests') });
  const roomsQuery = useQuery({ queryKey: ['acc-rooms'], queryFn: () => apiFetch<{ data: Room[] }>('/api/accommodation/rooms') });
  const guests = guestsQuery.data?.data ?? [];
  const rooms = (roomsQuery.data?.data ?? []).filter((r) => r.isActive && !['maintenance', 'inactive'].includes(r.status));

  const filteredGuests = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return guests;
    return guests.filter((g) => `${g.firstName} ${g.lastName}`.toLowerCase().includes(q) || (g.phone ?? '').includes(q));
  }, [guests, search]);

  const nights = useMemo(() => {
    const a = new Date(`${checkIn}T00:00:00Z`).getTime();
    const b = new Date(`${checkOut}T00:00:00Z`).getTime();
    if (!(b > a)) return 0;
    return Math.max(1, Math.ceil((b - a) / 86400000));
  }, [checkIn, checkOut]);

  const selectedRooms = rooms.filter((r) => roomIds.includes(r.id));
  const estTotal = selectedRooms.reduce((s, r) => s + r.effectiveRate * nights, 0);

  const createGuestMut = useMutation({
    mutationFn: () => apiFetch<{ data: Guest }>('/api/accommodation/guests', {
      method: 'POST',
      body: JSON.stringify({ firstName: gFirst.trim(), lastName: gLast.trim(), phone: gPhone.trim() || null })
    }),
    onSuccess: (res) => {
      setGuestId(res.data.id);
      setShowGuestForm(false);
      setGFirst(''); setGLast(''); setGPhone('');
      guestsQuery.refetch();
    }
  });

  const createMut = useMutation({
    mutationFn: () => apiFetch<{ data: { id: string } }>('/api/accommodation/reservations', {
      method: 'POST',
      body: JSON.stringify({
        guestId,
        checkInDate: new Date(`${checkIn}T12:00:00.000Z`).toISOString(),
        checkOutDate: new Date(`${checkOut}T12:00:00.000Z`).toISOString(),
        adults: Number(adults) || 1,
        children: Number(children) || 0,
        notes: notes.trim() || null,
        rooms: roomIds.map((id) => ({ roomId: id }))
      })
    }),
    onSuccess: (res) => onCreated(res.data.id)
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!guestId || roomIds.length === 0) return;
    createMut.mutate();
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-start justify-center p-4 overflow-y-auto">
      <form onSubmit={submit} className="w-full max-w-3xl bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-4 my-8">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">New Reservation</h2>
          <button type="button" onClick={onClose} className="text-sm text-slate-500">Close</button>
        </div>

        {/* Guest */}
        <div className="rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-sm font-medium text-slate-900">Guest</div>
            <button type="button" onClick={() => setShowGuestForm((v) => !v)} className="text-xs text-teal-700 inline-flex items-center gap-1">
              <UserPlus className="h-3.5 w-3.5" /> {showGuestForm ? 'Cancel new guest' : 'New guest'}
            </button>
          </div>
          {showGuestForm ? (
            <div className="grid gap-2 sm:grid-cols-4 items-end">
              <input required value={gFirst} onChange={(e) => setGFirst(e.target.value)} placeholder="First name" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input required value={gLast} onChange={(e) => setGLast(e.target.value)} placeholder="Last name" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input value={gPhone} onChange={(e) => setGPhone(e.target.value)} placeholder="Phone" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <button type="button" onClick={() => createGuestMut.mutate()} disabled={createGuestMut.isPending || !gFirst.trim() || !gLast.trim()} className="rounded-lg bg-slate-900 text-white text-sm px-3 py-2 disabled:opacity-60">
                {createGuestMut.isPending ? 'Saving…' : 'Save Guest'}
              </button>
            </div>
          ) : (
            <>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search guests by name or phone…" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                {filteredGuests.map((g) => (
                  <label key={g.id} className={`flex items-center gap-2 px-3 py-2 text-sm cursor-pointer ${guestId === g.id ? 'bg-teal-50' : 'hover:bg-slate-50'}`}>
                    <input type="radio" name="guest" checked={guestId === g.id} onChange={() => setGuestId(g.id)} />
                    <span className="font-medium">{g.firstName} {g.lastName}</span>
                    <span className="text-xs text-slate-500">{g.phone ?? ''}</span>
                  </label>
                ))}
                {filteredGuests.length === 0 && <div className="px-3 py-3 text-xs text-slate-500">No guests found. Create one above.</div>}
              </div>
            </>
          )}
        </div>

        {/* Dates */}
        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Check-in</label>
            <input type="date" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Check-out</label>
            <input type="date" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Adults</label>
            <input type="number" min="1" value={adults} onChange={(e) => setAdults(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Children</label>
            <input type="number" min="0" value={children} onChange={(e) => setChildren(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>

        {/* Rooms */}
        <div className="rounded-xl border border-slate-200 p-4 space-y-2">
          <div className="text-sm font-medium text-slate-900 flex items-center gap-2"><BedDouble className="h-4 w-4" /> Rooms ({nights} night{nights === 1 ? '' : 's'})</div>
          <div className="grid gap-2 sm:grid-cols-2">
            {rooms.map((r) => {
              const checked = roomIds.includes(r.id);
              return (
                <label key={r.id} className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm cursor-pointer ${checked ? 'border-slate-900 bg-slate-50' : 'border-slate-200 hover:border-slate-400'}`}>
                  <span className="flex items-center gap-2">
                    <input type="checkbox" checked={checked} onChange={() => setRoomIds((prev) => checked ? prev.filter((x) => x !== r.id) : [...prev, r.id])} />
                    <span className="font-medium">Room {r.roomNumber}</span>
                    <span className="text-xs text-slate-500">{r.categoryName}</span>
                  </span>
                  <span className="text-xs text-slate-600">{r.effectiveRate.toLocaleString()}/night</span>
                </label>
              );
            })}
            {rooms.length === 0 && <div className="text-xs text-slate-500">No rooms available. Configure rooms first.</div>}
          </div>
        </div>

        <div className="flex items-center justify-between text-sm">
          <span className="text-slate-600">Estimated room total: <span className="font-semibold text-slate-900">{estTotal.toLocaleString()} UGX</span></span>
          <span className="text-xs text-slate-500">{roomIds.length} room(s) × {nights} night(s)</span>
        </div>

        {createMut.isError && <div className="text-sm text-red-600">{(createMut.error as Error).message}</div>}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
          <button type="submit" disabled={createMut.isPending || !guestId || roomIds.length === 0 || nights <= 0} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2 disabled:opacity-60">
            {createMut.isPending ? 'Creating…' : 'Create Reservation'}
          </button>
        </div>
      </form>
    </div>
  );
}

function ReservationDetailModal({ id, onClose }: { id: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canCheckin = hasPermission('rooms.checkin');
  const canCheckout = hasPermission('rooms.checkout');
  const canCharge = hasPermission('rooms.folio.charge');
  const canReserve = hasPermission('rooms.reserve');

  const [chargeType, setChargeType] = useState('restaurant');
  const [chargeDesc, setChargeDesc] = useState('');
  const [chargeQty, setChargeQty] = useState('1');
  const [chargePrice, setChargePrice] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [payAmount, setPayAmount] = useState('');
  const [payRef, setPayRef] = useState('');
  const [cancelReason, setCancelReason] = useState('');

  const [extendNights, setExtendNights] = useState('1');
  const [changeFromRoomId, setChangeFromRoomId] = useState('');
  const [changeToRoomId, setChangeToRoomId] = useState('');
  const [changeRate, setChangeRate] = useState('');

  const allRoomsQuery = useQuery({
    queryKey: ['acc-rooms'],
    queryFn: () => apiFetch<{ data: { id: string; roomNumber: string; categoryName: string; status: string; isActive: boolean; effectiveRate: number }[] }>('/api/accommodation/rooms')
  });

  const detailQuery = useQuery({ queryKey: ['acc-reservation', id], queryFn: () => apiFetch<Detail>(`/api/accommodation/reservations/${id}`) });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['acc-reservation', id] });
    queryClient.invalidateQueries({ queryKey: ['acc-reservations'] });
    queryClient.invalidateQueries({ queryKey: ['acc-rooms'] });
    queryClient.invalidateQueries({ queryKey: ['acct-entries'] });
  };

  const checkinMut = useMutation({ mutationFn: () => apiFetch(`/api/accommodation/reservations/${id}/check-in`, { method: 'POST' }), onSuccess: refresh });
  const checkoutMut = useMutation({
    mutationFn: () => apiFetch<{ data: { totalCharges: number; applied: number; balance: number } }>(`/api/accommodation/reservations/${id}/check-out`, { method: 'POST' }),
    onSuccess: refresh
  });
  const cancelMut = useMutation({ mutationFn: () => apiFetch(`/api/accommodation/reservations/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason: cancelReason || null }) }), onSuccess: refresh });
    const extendMut = useMutation({
    mutationFn: () => apiFetch(`/api/accommodation/reservations/${id}/extend`, {
      method: 'POST', body: JSON.stringify({ nights: Number(extendNights) || 1 })
    }),
    onSuccess: () => { setExtendNights('1'); refresh(); }
  });
  const changeRoomMut = useMutation({
    mutationFn: () => apiFetch(`/api/accommodation/reservations/${id}/change-room`, {
      method: 'POST',
      body: JSON.stringify({
        fromRoomId: changeFromRoomId,
        toRoomId: changeToRoomId,
        nightlyRate: changeRate ? Number(changeRate) : undefined
      })
    }),
    onSuccess: () => { setChangeFromRoomId(''); setChangeToRoomId(''); setChangeRate(''); refresh(); }
  });
  const chargeMut = useMutation({
    mutationFn: () => apiFetch(`/api/accommodation/reservations/${id}/charges`, {
      method: 'POST',
      body: JSON.stringify({ chargeType, description: chargeDesc.trim(), quantity: Number(chargeQty) || 1, unitPrice: Number(chargePrice) || 0 })
    }),
    onSuccess: () => { setChargeDesc(''); setChargeQty('1'); setChargePrice(''); refresh(); }
  });
  const payMut = useMutation({
    mutationFn: () => apiFetch(`/api/accommodation/reservations/${id}/payments`, {
      method: 'POST',
      body: JSON.stringify({ method: payMethod, amount: Number(payAmount), reference: payRef.trim() || null })
    }),
    onSuccess: () => { setPayAmount(''); setPayRef(''); refresh(); }
  });

  if (detailQuery.isLoading) return <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"><div className="bg-white rounded-2xl p-6 text-sm text-slate-500">Loading reservation…</div></div>;
  if (detailQuery.isError || !detailQuery.data) return <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"><div className="bg-white rounded-2xl p-6 space-y-3"><div className="text-sm text-red-600">Unable to load reservation.</div><button onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">Close</button></div></div>;

  const { reservation, rooms, folio, charges, payments } = detailQuery.data;
  const isBooked = reservation.status === 'booked';
  const isCheckedIn = reservation.status === 'checked_in';
  const folioOpen = folio?.status === 'open';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-start justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-4xl bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-5 my-8">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{reservation.reservationNumber} — {reservation.status.replace(/_/g, ' ')}</h2>
            <div className="text-xs text-slate-500">{reservation.guestName} · {reservation.guestPhone ?? '—'} · {new Date(reservation.checkInDate).toLocaleDateString()} → {new Date(reservation.checkOutDate).toLocaleDateString()}</div>
          </div>
          <button onClick={onClose} className="text-sm text-slate-500 hover:text-slate-800">Close</button>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">Room total</div><div className="text-sm font-semibold">{reservation.roomTotal.toLocaleString()}</div></div>
          <div className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">Total charges</div><div className="text-sm font-semibold">{reservation.chargesTotal.toLocaleString()}</div></div>
          <div className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">Paid</div><div className="text-sm font-semibold text-emerald-700">{reservation.paidTotal.toLocaleString()}</div></div>
          <div className={`rounded-lg border p-3 ${reservation.balanceDue > 0 ? 'border-red-200 bg-red-50' : 'border-slate-200'}`}><div className="text-xs text-slate-500">Balance due</div><div className="text-sm font-semibold text-slate-900">{reservation.balanceDue.toLocaleString()}</div></div>
        </div>

        <div className="flex flex-wrap gap-2">
          {isBooked && canCheckin && (
            <button onClick={() => checkinMut.mutate()} disabled={checkinMut.isPending} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 text-white text-sm px-3 py-2 disabled:opacity-60">
              <LogIn className="h-4 w-4" /> {checkinMut.isPending ? 'Checking in…' : 'Check In'}
            </button>
          )}
          {isCheckedIn && canCheckout && (
            <button onClick={() => checkoutMut.mutate()} disabled={checkoutMut.isPending} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 text-white text-sm px-3 py-2 disabled:opacity-60">
              <LogOut className="h-4 w-4" /> {checkoutMut.isPending ? 'Checking out…' : 'Check Out'}
            </button>
          )}

                    {isCheckedIn && canCheckin && (
            <div className="inline-flex items-center gap-2">
              <input type="number" min="1" step="1" value={extendNights} onChange={(e) => setExtendNights(e.target.value)} className="w-16 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
              <button onClick={() => extendMut.mutate()} disabled={extendMut.isPending} className="rounded-lg border border-slate-300 text-sm px-3 py-2">{extendMut.isPending ? 'Extending…' : 'Extend Stay'}</button>
            </div>
          )}
          {isCheckedIn && canCheckin && rooms.length > 0 && (
            <div className="inline-flex flex-wrap items-center gap-2">
              <select value={changeFromRoomId} onChange={(e) => setChangeFromRoomId(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm bg-white">
                <option value="">From room…</option>
                {rooms.map((r) => <option key={r.id} value={r.roomId}>Room {r.roomNumber}</option>)}
              </select>
              <select value={changeToRoomId} onChange={(e) => setChangeToRoomId(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm bg-white">
                <option value="">To room…</option>
                {(allRoomsQuery.data?.data ?? []).filter((r) => r.isActive && r.status !== 'occupied' && r.status !== 'maintenance' && r.status !== 'inactive').map((r) => (
                  <option key={r.id} value={r.id}>Room {r.roomNumber} ({r.categoryName}) — {r.effectiveRate.toLocaleString()}/night</option>
                ))}
              </select>
              <input type="number" min="0" step="100" value={changeRate} onChange={(e) => setChangeRate(e.target.value)} placeholder="Rate override (optional)" className="w-40 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
              <button onClick={() => changeRoomMut.mutate()} disabled={changeRoomMut.isPending || !changeFromRoomId || !changeToRoomId} className="rounded-lg border border-slate-300 text-sm px-3 py-2 disabled:opacity-50">{changeRoomMut.isPending ? 'Changing…' : 'Change Room'}</button>
            </div>
          )}
          {isBooked && canReserve && (
            <div className="inline-flex items-center gap-2">
              <input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Cancel reason" className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
              <button onClick={() => cancelMut.mutate()} disabled={cancelMut.isPending} className="inline-flex items-center gap-1 rounded-lg border border-red-300 text-red-700 text-sm px-3 py-2"><Ban className="h-3.5 w-3.5" /> Cancel</button>
            </div>
          )}
        </div>

        {(checkinMut.isError || checkoutMut.isError || cancelMut.isError || extendMut.isError || changeRoomMut.isError) && (
          <div className="text-sm text-red-600">{((checkinMut.error || checkoutMut.error || cancelMut.error || extendMut.error || changeRoomMut.error) as Error).message}</div>
        )}

        {checkoutMut.isSuccess && checkoutMut.data && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            Checked out. Charges {checkoutMut.data.data.totalCharges.toLocaleString()} · Deposits applied {checkoutMut.data.data.applied.toLocaleString()} · Remaining balance {checkoutMut.data.data.balance.toLocaleString()}
          </div>
        )}

        <div>
          <h3 className="text-sm font-semibold text-slate-900 mb-2">Rooms</h3>
          <table className="w-full text-sm border border-slate-200 rounded overflow-hidden">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2 text-left">Room</th><th className="px-3 py-2 text-left">Category</th><th className="px-3 py-2 text-right">Rate</th><th className="px-3 py-2 text-right">Nights</th><th className="px-3 py-2 text-right">Total</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rooms.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2 font-medium">{r.roomNumber}</td>
                  <td className="px-3 py-2 text-slate-600">{r.categoryName ?? '—'}</td>
                  <td className="px-3 py-2 text-right">{r.nightlyRate.toLocaleString()}</td>
                  <td className="px-3 py-2 text-right">{r.nights}</td>
                  <td className="px-3 py-2 text-right">{r.lineTotal.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {folio && (
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2"><Receipt className="h-4 w-4" /> Folio ({folio.status})</h3>
            {charges.length > 0 && (
              <table className="w-full text-sm border border-slate-200 rounded overflow-hidden">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2 text-left">Date</th><th className="px-3 py-2 text-left">Type</th><th className="px-3 py-2 text-left">Description</th><th className="px-3 py-2 text-right">Amount</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {charges.map((ch) => (
                    <tr key={ch.id}>
                      <td className="px-3 py-2 text-xs text-slate-500">{new Date(ch.chargeDate).toLocaleString()}</td>
                      <td className="px-3 py-2 text-xs capitalize">{ch.chargeType.replace(/_/g, ' ')}</td>
                      <td className="px-3 py-2">{ch.description}</td>
                      <td className="px-3 py-2 text-right font-medium">{ch.amount.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {canCharge && folioOpen && (
              <div className="rounded-lg border border-slate-200 p-3 space-y-2">
                <div className="text-xs font-medium text-slate-600">Add charge to folio</div>
                <div className="grid gap-2 sm:grid-cols-[1fr_2fr_1fr_1fr_auto] items-end">
                  <select value={chargeType} onChange={(e) => setChargeType(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                    <option value="restaurant">Restaurant</option><option value="bar">Bar</option><option value="other">Other</option>
                  </select>
                  <input required value={chargeDesc} onChange={(e) => setChargeDesc(e.target.value)} placeholder="Description" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <input type="number" step="0.001" min="0" value={chargeQty} onChange={(e) => setChargeQty(e.target.value)} placeholder="Qty" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <input type="number" step="0.01" min="0" value={chargePrice} onChange={(e) => setChargePrice(e.target.value)} placeholder="Unit price" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <button onClick={() => chargeMut.mutate()} disabled={chargeMut.isPending || !chargeDesc.trim() || Number(chargePrice) <= 0} className="rounded-lg bg-slate-900 text-white text-sm px-3 py-2 disabled:opacity-60">{chargeMut.isPending ? 'Adding…' : 'Add'}</button>
                </div>
                {chargeMut.isError && <div className="text-sm text-red-600">{(chargeMut.error as Error).message}</div>}
              </div>
            )}

            {payments.length > 0 && (
              <div>
                <div className="text-xs font-medium text-slate-600 mb-1">Payments</div>
                <div className="space-y-1">
                  {payments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded px-2 py-1">
                      <span className="capitalize">{p.method}{p.isDeposit ? ' (deposit)' : ''}{p.reference ? ` · ${p.reference}` : ''}</span>
                      <span>{p.amount.toLocaleString()} · {new Date(p.paidAt).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {canCharge && (
              <div className="rounded-lg border border-slate-200 p-3 space-y-2">
                <div className="text-xs font-medium text-slate-600">Record payment {folioOpen ? '(deposit → 2100)' : '(settle → 1100)'}</div>
                <div className="grid gap-2 sm:grid-cols-[1fr_1fr_2fr_auto] items-end">
                  <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                    <option value="cash">Cash</option><option value="mtn">MTN</option><option value="airtel">Airtel</option><option value="bank">Bank</option>
                  </select>
                  <input type="number" step="0.01" min="0" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} placeholder="Amount" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Reference (optional)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <button onClick={() => payMut.mutate()} disabled={payMut.isPending || !payAmount || Number(payAmount) <= 0} className="rounded-lg bg-slate-900 text-white text-sm px-3 py-2 disabled:opacity-60">{payMut.isPending ? 'Recording…' : 'Record Payment'}</button>
                </div>
                {payMut.isError && <div className="text-sm text-red-600">{(payMut.error as Error).message}</div>}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function RoomCalendar() {
  const [fromDate, setFromDate] = useState(new Date().toISOString().slice(0, 10));
  const [daysCount, setDaysCount] = useState('14');

  const from = new Date(`${fromDate}T00:00:00.000Z`);
  const to = new Date(from.getTime() + (Number(daysCount) || 14) * 86400000);

  const q = useQuery({
    queryKey: ['acc-calendar', fromDate, daysCount],
    queryFn: () => apiFetch<{ data: { rooms: any[]; bookings: any[] } }>(
      `/api/accommodation/calendar?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`
    )
  });

  const days = useMemo(() => {
    const arr: string[] = [];
    const n = Number(daysCount) || 14;
    for (let i = 0; i < n; i++) arr.push(new Date(from.getTime() + i * 86400000).toISOString().slice(0, 10));
    return arr;
  }, [fromDate, daysCount]);

  const data = q.data?.data;
  const rooms = data?.rooms ?? [];
  const bookings = data?.bookings ?? [];

  function bookingFor(roomId: string, day: string) {
    return bookings.find((b: any) => {
      if (b.roomId !== roomId) return false;
      const ci = new Date(b.checkInDate).toISOString().slice(0, 10);
      const co = new Date(b.checkOutDate).toISOString().slice(0, 10);
      return day >= ci && day < co;
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">From</label>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Days</label>
          <select value={daysCount} onChange={(e) => setDaysCount(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
            <option value="7">7 days</option>
            <option value="14">14 days</option>
            <option value="30">30 days</option>
          </select>
        </div>
      </div>

      {q.isLoading && <div className="text-sm text-slate-500">Loading calendar…</div>}

      {data && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-3 py-2 sticky left-0 bg-slate-50">Room</th>
                {days.map((d) => <th key={d} className="px-2 py-2 text-center">{d.slice(5)}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rooms.map((r: any) => (
                <tr key={r.id}>
                  <td className="px-3 py-2 font-medium sticky left-0 bg-white">
                    {r.roomNumber} <span className="text-slate-400">({r.status})</span>
                  </td>
                  {days.map((d) => {
                    const b = bookingFor(r.id, d);
                    return (
                      <td key={d} className={`px-2 py-2 text-center border-l border-slate-100 ${
                        b ? (b.status === 'checked_in' ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800') : ''}`}>
                        {b ? (b.status === 'checked_in' ? 'IN' : 'B') : ''}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {rooms.length === 0 && <tr><td colSpan={days.length + 1} className="px-3 py-6 text-center text-slate-500">No rooms.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

