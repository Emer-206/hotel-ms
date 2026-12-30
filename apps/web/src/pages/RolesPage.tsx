import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';

type RoleRow = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
  assignedUsers: number;
};

type PermissionRow = { code: string; module: string; description: string };

export function RolesPage() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<RoleRow | null>(null);
  const [showModal, setShowModal] = useState(false);

  const rolesQuery = useQuery({
    queryKey: ['roles'],
    queryFn: () => apiFetch<{ data: RoleRow[] }>('/api/roles')
  });
  const permsQuery = useQuery({
    queryKey: ['permissions'],
    queryFn: () => apiFetch<{ data: PermissionRow[] }>('/api/roles/permissions')
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/roles/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['roles'] })
  });

  const roles = rolesQuery.data?.data ?? [];
  const permissions = permsQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Roles & Permissions</h1>
          <p className="text-sm text-slate-500 mt-1">
            Configure what each staff role can access. Changes apply immediately on next request.
          </p>
        </div>
        <button
          onClick={() => {
            setEditing(null);
            setShowModal(true);
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium px-4 py-2"
        >
          <Plus className="h-4 w-4" /> New Role
        </button>
      </div>

      {deleteMut.isError && <div className="text-sm text-red-600">{(deleteMut.error as Error).message}</div>}

      <div className="grid gap-4 md:grid-cols-2">
        {roles.map((role) => (
          <div key={role.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-teal-600" />
                  <h2 className="font-semibold text-slate-900">{role.name}</h2>
                  {role.isSystem && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase text-slate-500">System</span>
                  )}
                </div>
                <div className="text-xs font-mono text-slate-500 mt-0.5">{role.code}</div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setEditing(role);
                    setShowModal(true);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900"
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
                {!role.isSystem && (
                  <button
                    onClick={() => {
                      if (confirm(`Delete role ${role.name}?`)) deleteMut.mutate(role.id);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-800"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                )}
              </div>
            </div>
            {role.description && <p className="text-xs text-slate-500">{role.description}</p>}
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span>{role.permissions.length} permissions</span>
              <span>·</span>
              <span>{role.assignedUsers} user{role.assignedUsers === 1 ? '' : 's'}</span>
            </div>
          </div>
        ))}
      </div>

      {showModal && (
        <RoleModal
          role={editing}
          permissions={permissions}
          onClose={() => setShowModal(false)}
          onSaved={() => {
            setShowModal(false);
            queryClient.invalidateQueries({ queryKey: ['roles'] });
          }}
        />
      )}
    </div>
  );
}

function RoleModal({
  role,
  permissions,
  onClose,
  onSaved
}: {
  role: RoleRow | null;
  permissions: PermissionRow[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = Boolean(role);
  const [code, setCode] = useState(role?.code ?? '');
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [selected, setSelected] = useState<string[]>(role?.permissions ?? []);

  const grouped = useMemo(() => {
    const map = new Map<string, PermissionRow[]>();
    for (const p of permissions) {
      const list = map.get(p.module) ?? [];
      list.push(p);
      map.set(p.module, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [permissions]);

  const mutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      role
        ? apiFetch(`/api/roles/${role.id}`, { method: 'PATCH', body: JSON.stringify(payload) })
        : apiFetch('/api/roles', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: onSaved
  });

  function toggle(codeVal: string, checked: boolean) {
    setSelected((prev) => (checked ? [...prev, codeVal] : prev.filter((c) => c !== codeVal)));
  }

  function toggleModule(items: PermissionRow[], checked: boolean) {
    const codes = items.map((i) => i.code);
    setSelected((prev) =>
      checked ? Array.from(new Set([...prev, ...codes])) : prev.filter((c) => !codes.includes(c))
    );
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isEdit) {
      mutation.mutate({
        code: code.trim().toUpperCase(),
        name: name.trim(),
        description: description.trim() || null,
        permissions: selected
      });
    } else {
      mutation.mutate({
        name: name.trim(),
        description: description.trim() || null,
        permissions: selected
      });
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <form onSubmit={onSubmit} className="w-full max-w-2xl bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">{isEdit ? `Edit Role — ${role?.name}` : 'Create Role'}</h2>
          <button type="button" onClick={onClose} className="text-sm text-slate-500 hover:text-slate-800">Close</button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Code</label>
            <input
              required
              disabled={isEdit}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="NIGHT_AUDITOR"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Name</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
          <input value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>

        <div className="space-y-3">
          <div className="text-sm font-medium text-slate-800">Permissions</div>
          {grouped.map(([module, items]) => {
            const allChecked = items.every((i) => selected.includes(i.code));
            return (
              <div key={module} className="rounded-lg border border-slate-200 p-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-600 mb-2">
                  <input
                    type="checkbox"
                    checked={allChecked}
                    onChange={(e) => toggleModule(items, e.target.checked)}
                  />
                  {module}
                </label>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {items.map((p) => (
                    <label key={p.code} className="inline-flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={selected.includes(p.code)}
                        onChange={(e) => toggle(p.code, e.target.checked)}
                      />
                      <span className="font-mono text-[11px] text-slate-500">{p.code}</span>
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {mutation.isError && <div className="text-sm text-red-600">{(mutation.error as Error).message}</div>}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700">Cancel</button>
          <button type="submit" disabled={mutation.isPending} className="rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium px-4 py-2 disabled:opacity-60">
            {mutation.isPending ? 'Saving…' : isEdit ? 'Save Role' : 'Create Role'}
          </button>
        </div>
      </form>
    </div>
  );
}