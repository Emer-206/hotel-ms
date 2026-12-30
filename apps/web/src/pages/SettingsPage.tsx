import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

type SettingsResponse = {
  hotel: { id: string; code: string; name: string; status: string } | null;
  settings: {
    currencyCode: string;
    timezone: string;
    phone: string | null;
    email: string | null;
    address: string | null;
    receiptFooter: string | null;
  } | null;
};

export function SettingsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('settings.manage');
  const queryClient = useQueryClient();

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<SettingsResponse>('/api/settings')
  });

  const [hotelName, setHotelName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [receiptFooter, setReceiptFooter] = useState('');

  useEffect(() => {
    if (!settingsQuery.data) return;
    setHotelName(settingsQuery.data.hotel?.name ?? '');
    setPhone(settingsQuery.data.settings?.phone ?? '');
    setEmail(settingsQuery.data.settings?.email ?? '');
    setAddress(settingsQuery.data.settings?.address ?? '');
    setReceiptFooter(settingsQuery.data.settings?.receiptFooter ?? '');
  }, [settingsQuery.data]);

  const saveMutation = useMutation({
  mutationFn: (payload: Record<string, string | null | undefined>) =>
    apiFetch<{ ok: boolean }>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ['settings'] });
  }
});

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    saveMutation.mutate({
      hotelName: hotelName.trim() || undefined,
      phone: phone.trim() || null,
      email: email.trim() || null,
      address: address.trim() || null,
      receiptFooter: receiptFooter.trim() || null
    });
  }

  if (settingsQuery.isLoading) {
    return <div className="text-sm text-slate-500">Loading hotel settings…</div>;
  }

  if (settingsQuery.isError) {
    return <div className="text-sm text-red-600">Unable to load settings.</div>;
  }

  const hotel = settingsQuery.data?.hotel;
  const settings = settingsQuery.data?.settings;

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Hotel Settings</h1>
        <p className="text-sm text-slate-500 mt-1">
          Profile details used on receipts and documents. Hotel code <span className="font-mono">{hotel?.code}</span>.
        </p>
      </div>

      {!canManage && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm px-3 py-2">
          You have read-only access. Changing settings requires the <code>settings.manage</code> permission.
        </div>
      )}

      <form onSubmit={onSubmit} className="rounded-xl bg-white border border-slate-200 p-6 space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Hotel name</label>
          <input
            type="text"
            value={hotelName}
            onChange={(e) => setHotelName(e.target.value)}
            disabled={!canManage}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Phone</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={!canManage}
              placeholder="+256 ..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={!canManage}
              placeholder="info@riosuites.ug"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Address</label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            disabled={!canManage}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Receipt footer</label>
          <input
            type="text"
            value={receiptFooter}
            onChange={(e) => setReceiptFooter(e.target.value)}
            disabled={!canManage}
            placeholder="Thank you for staying with us"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
          />
        </div>

        <div className="text-xs text-slate-500">
          Currency: <span className="font-medium">{settings?.currencyCode ?? 'UGX'}</span> · Timezone:{' '}
          <span className="font-medium">{settings?.timezone ?? 'Africa/Kampala'}</span>
        </div>

        {canManage && (
          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-medium px-4 py-2"
            >
              {saveMutation.isPending ? 'Saving…' : 'Save changes'}
            </button>
            {saveMutation.isSuccess && <span className="text-sm text-emerald-600">Saved</span>}
            {saveMutation.isError && <span className="text-sm text-red-600">Save failed</span>}
          </div>
        )}
      </form>
    </div>
  );
}