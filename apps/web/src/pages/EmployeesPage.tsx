import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Users, Building2, Pencil, KeyRound, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

type RoleOption = { id: string; code: string; name: string; isSystem: boolean };
type Department = { id: string; code: string; name: string; description: string | null; isActive: boolean };
type Employee = {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  position: string | null;
  status: string;
  hiredAt: string | null;
  departmentId: string | null;
  departmentName: string | null;
  userId: string | null;
  userEmail: string | null;
  userIsActive: boolean | null;
  userLastLoginAt: string | null;
  roles: { id: string; code: string; name: string }[];
};

export function EmployeesPage() {
  const { hasPermission } = useAuth();
  const canAssignRoles = hasPermission('roles.manage');
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'employees' | 'departments'>('employees');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showEmpModal, setShowEmpModal] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [accountEmp, setAccountEmp] = useState<Employee | null>(null);

  const employeesQuery = useQuery({
    queryKey: ['employees'],
    queryFn: () => apiFetch<{ data: Employee[] }>('/api/employees')
  });
  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: () => apiFetch<{ data: Department[] }>('/api/departments')
  });
  const rolesQuery = useQuery({
    queryKey: ['roles'],
    queryFn: () => apiFetch<{ data: RoleOption[] }>('/api/roles')
  });

  const departments = departmentsQuery.data?.data ?? [];
  const roles = rolesQuery.data?.data ?? [];

  const filteredEmployees = useMemo(() => {
    const list = employeesQuery.data?.data ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((e) => {
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (!q) return true;
      return (
        `${e.firstName} ${e.lastName}`.toLowerCase().includes(q) ||
        e.employeeNumber.toLowerCase().includes(q) ||
        (e.position ?? '').toLowerCase().includes(q) ||
        (e.userEmail ?? '').toLowerCase().includes(q)
      );
    });
  }, [employeesQuery.data, search, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Employees & Departments</h1>
          <p className="text-sm text-slate-500 mt-1">Manage staff records, login accounts, departments and roles.</p>
        </div>
        {tab === 'employees' && (
          <button
            onClick={() => {
              setEditingEmp(null);
              setShowEmpModal(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium px-4 py-2"
          >
            <Plus className="h-4 w-4" />
            Add Employee
          </button>
        )}
      </div>

      <div className="flex gap-2 border-b border-slate-200">
        <button
          onClick={() => setTab('employees')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-sm border-b-2 -mb-px transition ${
            tab === 'employees' ? 'border-slate-900 text-slate-900 font-medium' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="h-4 w-4" /> Employees ({(employeesQuery.data?.data ?? []).length})
        </button>
        <button
          onClick={() => setTab('departments')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-sm border-b-2 -mb-px transition ${
            tab === 'departments' ? 'border-slate-900 text-slate-900 font-medium' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Building2 className="h-4 w-4" /> Departments ({departments.length})
        </button>
      </div>

      {tab === 'employees' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, number, position, email…"
              className="flex-1 min-w-[220px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="on_leave">On leave</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>

          {employeesQuery.isLoading && <div className="text-sm text-slate-500">Loading employees…</div>}
          {employeesQuery.isError && <div className="text-sm text-red-600">Unable to load employees.</div>}

          {employeesQuery.data && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Emp #</th>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">Login Account</th>
                    <th className="px-4 py-3">Roles</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEmployees.map((emp) => (
                    <tr key={emp.id}>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">{emp.employeeNumber}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{emp.firstName} {emp.lastName}</div>
                        {emp.position && <div className="text-xs text-slate-500">{emp.position}</div>}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{emp.departmentName ?? '—'}</td>
                      <td className="px-4 py-3">
                        {emp.userEmail ? (
                          <div>
                            <div className="text-slate-800 text-xs">{emp.userEmail}</div>
                            {!emp.userIsActive && <span className="text-[11px] text-amber-600">Disabled</span>}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">No account</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {emp.roles.map((r) => (
                            <span key={r.id} className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
                              {r.name}
                            </span>
                          ))}
                          {emp.roles.length === 0 && <span className="text-xs text-slate-400">—</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                            emp.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700'
                              : emp.status === 'on_leave'
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {emp.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                        <button
                          onClick={() => {
                            setEditingEmp(emp);
                            setShowEmpModal(true);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900"
                        >
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </button>
                        <button
                          onClick={() => setAccountEmp(emp)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900"
                        >
                          <KeyRound className="h-3.5 w-3.5" /> Account
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredEmployees.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                        No employees match the current filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'departments' && (
        <DepartmentsTab
          departments={departments}
          onChanged={() => queryClient.invalidateQueries({ queryKey: ['departments'] })}
        />
      )}

      {showEmpModal && (
        <EmployeeFormModal
          employee={editingEmp}
          departments={departments}
          roles={roles}
          canAssignRoles={canAssignRoles}
          onClose={() => setShowEmpModal(false)}
          onSaved={() => {
            setShowEmpModal(false);
            queryClient.invalidateQueries({ queryKey: ['employees'] });
          }}
        />
      )}

      {accountEmp && (
        <AccountModal
          employee={accountEmp}
          roles={roles}
          canAssignRoles={canAssignRoles}
          onClose={() => setAccountEmp(null)}
          onChanged={() => queryClient.invalidateQueries({ queryKey: ['employees'] })}
        />
      )}
    </div>
  );
}

function EmployeeFormModal({
  employee,
  departments,
  roles,
  canAssignRoles,
  onClose,
  onSaved
}: {
  employee: Employee | null;
  departments: Department[];
  roles: RoleOption[];
  canAssignRoles: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = Boolean(employee);
  const [employeeNumber, setEmployeeNumber] = useState(employee?.employeeNumber ?? '');
  const [firstName, setFirstName] = useState(employee?.firstName ?? '');
  const [lastName, setLastName] = useState(employee?.lastName ?? '');
  const [phone, setPhone] = useState(employee?.phone ?? '');
  const [position, setPosition] = useState(employee?.position ?? '');
  const [departmentId, setDepartmentId] = useState(employee?.departmentId ?? '');
  const [status, setStatus] = useState(employee?.status ?? 'active');
  const [hiredAt, setHiredAt] = useState(employee?.hiredAt ?? '');
  const [createAccount, setCreateAccount] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [roleIds, setRoleIds] = useState<string[]>([]);

  const mutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      employee
        ? apiFetch(`/api/employees/${employee.id}`, { method: 'PATCH', body: JSON.stringify(payload) })
        : apiFetch('/api/employees', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: onSaved
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const payload: Record<string, unknown> = {
      employeeNumber: employeeNumber.trim(),
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      phone: phone.trim() || null,
      position: position.trim() || null,
      departmentId: departmentId || null,
      status,
      hiredAt: hiredAt || null
    };
    if (!isEdit && createAccount) {
      payload.createAccount = true;
      payload.email = email.trim();
      payload.password = password;
      payload.roleIds = roleIds;
    }
    mutation.mutate(payload);
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <form onSubmit={onSubmit} className="w-full max-w-lg bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">{isEdit ? 'Edit Employee' : 'Add Employee'}</h2>
          <button type="button" onClick={onClose} className="text-sm text-slate-500 hover:text-slate-800">Close</button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Employee number</label>
            <input required value={employeeNumber} onChange={(e) => setEmployeeNumber(e.target.value)} placeholder="EMP-0002" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="active">Active</option>
              <option value="on_leave">On leave</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">First name</label>
            <input required value={firstName} onChange={(e) => setFirstName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Last name</label>
            <input required value={lastName} onChange={(e) => setLastName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Position</label>
            <input value={position} onChange={(e) => setPosition(e.target.value)} placeholder="e.g. Head Chef" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Phone</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Department</label>
            <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
              <option value="">— None —</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Hired date</label>
            <input type="date" value={hiredAt} onChange={(e) => setHiredAt(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </div>

        {!isEdit && (
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={createAccount} onChange={(e) => setCreateAccount(e.target.checked)} />
              Create a system login account for this employee
            </label>
            {createAccount && (
              <div className="space-y-3 rounded-lg bg-slate-50 p-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Login email</label>
                    <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Initial password (min 8)</label>
                    <input required type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-600 mb-1">Assign roles {!canAssignRoles && <span className="text-amber-600">(requires roles.manage)</span>}</div>
                  <div className="grid gap-1 sm:grid-cols-2 max-h-40 overflow-y-auto">
                    {roles.map((r) => (
                      <label key={r.id} className="inline-flex items-center gap-2 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          disabled={!canAssignRoles}
                          checked={roleIds.includes(r.id)}
                          onChange={(e) =>
                            setRoleIds((prev) => (e.target.checked ? [...prev, r.id] : prev.filter((x) => x !== r.id)))
                          }
                        />
                        {r.name}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {mutation.isError && <div className="text-sm text-red-600">{(mutation.error as Error).message}</div>}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700">Cancel</button>
          <button type="submit" disabled={mutation.isPending} className="rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium px-4 py-2 disabled:opacity-60">
            {mutation.isPending ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Employee'}
          </button>
        </div>
      </form>
    </div>
  );
}

function AccountModal({
  employee,
  roles,
  canAssignRoles,
  onClose,
  onChanged
}: {
  employee: Employee;
  roles: RoleOption[];
  canAssignRoles: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const hasAccount = Boolean(employee.userId);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [roleIds, setRoleIds] = useState<string[]>(employee.roles.map((r) => r.id));
  const [isActive, setIsActive] = useState(employee.userIsActive ?? true);
  const [newPassword, setNewPassword] = useState('');

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/employees/${employee.id}/account`, {
        method: 'POST',
        body: JSON.stringify({ email, password, roleIds })
      }),
    onSuccess: () => {
      onChanged();
      onClose();
    }
  });

  const updateMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch(`/api/employees/${employee.id}/account`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      }),
    onSuccess: onChanged
  });

  const resetMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/employees/${employee.id}/account/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ password: newPassword })
      }),
    onSuccess: () => setNewPassword('')
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">
            Account — {employee.firstName} {employee.lastName}
          </h2>
          <button onClick={onClose} className="text-sm text-slate-500 hover:text-slate-800">Close</button>
        </div>

        {!hasAccount ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createMut.mutate();
            }}
            className="space-y-3"
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Password (min 8)</label>
              <input required type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <div className="text-xs font-medium text-slate-600 mb-1">Roles {!canAssignRoles && <span className="text-amber-600">(requires roles.manage)</span>}</div>
              <div className="grid gap-1 sm:grid-cols-2">
                {roles.map((r) => (
                  <label key={r.id} className="inline-flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      disabled={!canAssignRoles}
                      checked={roleIds.includes(r.id)}
                      onChange={(e) =>
                        setRoleIds((prev) => (e.target.checked ? [...prev, r.id] : prev.filter((x) => x !== r.id)))
                      }
                    />
                    {r.name}
                  </label>
                ))}
              </div>
            </div>
            {createMut.isError && <div className="text-sm text-red-600">{(createMut.error as Error).message}</div>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
              <button type="submit" disabled={createMut.isPending} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">
                {createMut.isPending ? 'Creating…' : 'Create Account'}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
              Signed in as <span className="font-medium">{employee.userEmail}</span>
            </div>

            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => {
                  setIsActive(e.target.checked);
                  updateMut.mutate({ isActive: e.target.checked });
                }}
              />
              Account is active (can sign in)
            </label>

            <div>
              <div className="text-xs font-medium text-slate-600 mb-1">Assigned roles {!canAssignRoles && <span className="text-amber-600">(requires roles.manage)</span>}</div>
              <div className="grid gap-1 sm:grid-cols-2">
                {roles.map((r) => (
                  <label key={r.id} className="inline-flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      disabled={!canAssignRoles || updateMut.isPending}
                      checked={roleIds.includes(r.id)}
                      onChange={(e) => {
                        const next = e.target.checked ? [...roleIds, r.id] : roleIds.filter((x) => x !== r.id);
                        setRoleIds(next);
                        if (canAssignRoles) updateMut.mutate({ roleIds: next });
                      }}
                    />
                    {r.name}
                  </label>
                ))}
              </div>
            </div>

            <div className="border-t border-slate-200 pt-3 space-y-2">
              <div className="text-xs font-medium text-slate-600">Reset password</div>
              <div className="flex gap-2">
                <input
                  type="password"
                  minLength={8}
                  placeholder="New password (min 8)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  disabled={resetMut.isPending || newPassword.length < 8}
                  onClick={() => resetMut.mutate()}
                  className="rounded-lg bg-slate-900 text-white text-xs font-medium px-3 py-2 disabled:opacity-50"
                >
                  {resetMut.isPending ? 'Saving…' : 'Reset'}
                </button>
              </div>
              {resetMut.isSuccess && <div className="text-xs text-emerald-600">Password updated; user must change on next login.</div>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function DepartmentsTab({
  departments,
  onChanged
}: {
  departments: Department[];
  onChanged: () => void;
}) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/departments', {
        method: 'POST',
        body: JSON.stringify({ code, name, description: description.trim() || null })
      }),
    onSuccess: () => {
      setCode('');
      setName('');
      setDescription('');
      onChanged();
    }
  });

  const toggleMut = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiFetch(`/api/departments/${id}`, { method: 'PATCH', body: JSON.stringify({ isActive }) }),
    onSuccess: onChanged
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/departments/${id}`, { method: 'DELETE' }),
    onSuccess: onChanged
  });

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          createMut.mutate();
        }}
        className="rounded-xl border border-slate-200 bg-white p-4 grid gap-3 sm:grid-cols-[140px_1fr_1fr_auto] items-end"
      >
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Code</label>
          <input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="HOUSEKEEPING" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Name</label>
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Housekeeping" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
          <input value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <button type="submit" disabled={createMut.isPending} className="rounded-lg bg-slate-900 text-white text-sm font-medium px-4 py-2">
          Add
        </button>
      </form>
      {createMut.isError && <div className="text-sm text-red-600">{(createMut.error as Error).message}</div>}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Description</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {departments.map((d) => (
              <tr key={d.id}>
                <td className="px-4 py-2.5 font-mono text-xs">{d.code}</td>
                <td className="px-4 py-2.5 font-medium text-slate-900">{d.name}</td>
                <td className="px-4 py-2.5 text-slate-600">{d.description ?? '—'}</td>
                <td className="px-4 py-2.5">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${d.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                    {d.isActive ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right space-x-2">
                  <button
                    onClick={() => toggleMut.mutate({ id: d.id, isActive: !d.isActive })}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    {d.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                  <button
                    onClick={() => {
                      if (confirm(`Delete department ${d.name}?`)) deleteMut.mutate(d.id);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-800"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {deleteMut.isError && <div className="p-3 text-sm text-red-600">{(deleteMut.error as Error).message}</div>}
      </div>
    </div>
  );
}