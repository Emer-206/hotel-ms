import { z } from 'zod';

export const SESSION_COOKIE = 'hms_session';

export const PERMISSION_CODES = [
  'settings.view',
  'settings.manage',
  'employees.manage',
  'roles.manage',
  'audit.view',
  'approvals.view',
  'approvals.decide',
  'dashboard.view',
  'reports.view',
  'reports.financial',
  'accounting.view',
  'accounting.post',
  'accounting.reverse',
  'cashier.till.open',
  'cashier.till.close',
  'cashier.payment.record',
  'cashier.handover',
  'pos.order.create',
  'pos.order.manage',
  'pos.order.serve',
  'pos.payment.record',
  'kitchen.view',
  'kitchen.update',
  'inventory.view',
  'inventory.receive',
  'inventory.issue',
  'inventory.transfer',
  'inventory.adjust',
  'inventory.count',
  'rooms.view',
  'rooms.configure',
  'rooms.reserve',
  'rooms.checkin',
  'rooms.checkout',
  'rooms.folio.charge',
  'events.view',
  'events.manage',
  'debtors.view',
  'debtors.manage',
  'loans.view',
  'loans.manage',
  'payroll.view',
  'payroll.manage'
] as const;

export type PermissionCode = (typeof PERMISSION_CODES)[number];

export const PERMISSIONS: { code: PermissionCode; module: string; description: string }[] =
  PERMISSION_CODES.map((code) => ({
    code,
    module: code.split('.')[0] ?? code,
    description: code.replace(/\./g, ' ')
  }));

export type RoleTemplate = {
  code: string;
  name: string;
  description: string;
  permissions: PermissionCode[] | 'all';
};

const MANAGER_EXCLUDED: PermissionCode[] = [
  'settings.manage',
  'roles.manage',
  'accounting.post',
  'accounting.reverse',
  'payroll.manage',
  'loans.manage'
];

export const DEFAULT_ROLES: RoleTemplate[] = [
  { code: 'director', name: 'Director', description: 'Executive access', permissions: 'all' },
  {
    code: 'manager',
    name: 'Manager',
    description: 'Operations oversight and approvals',
    permissions: PERMISSION_CODES.filter((p) => !MANAGER_EXCLUDED.includes(p))
  },
  {
    code: 'sysadmin',
    name: 'System Administrator',
    description: 'System configuration and user administration',
    permissions: ['settings.view', 'settings.manage', 'employees.manage', 'roles.manage', 'audit.view', 'dashboard.view']
  },
  {
    code: 'accountant',
    name: 'Accountant',
    description: 'Financial records and reconciliation',
    permissions: [
      'accounting.view', 'accounting.post', 'accounting.reverse',
      'debtors.view', 'debtors.manage', 'loans.view', 'loans.manage',
      'payroll.view', 'payroll.manage', 'reports.view', 'reports.financial',
      'dashboard.view', 'approvals.view', 'audit.view', 'settings.view', 'cashier.till.close'
    ]
  },
  {
    code: 'receptionist',
    name: 'Receptionist',
    description: 'Accommodation operations',
    permissions: ['rooms.view', 'rooms.reserve', 'rooms.checkin', 'rooms.checkout', 'rooms.folio.charge', 'dashboard.view', 'settings.view']
  },
  {
    code: 'cashier',
    name: 'Cashier',
    description: 'Payments and till operations',
    permissions: ['cashier.till.open', 'cashier.till.close', 'cashier.payment.record', 'cashier.handover', 'pos.payment.record', 'debtors.view', 'dashboard.view', 'reports.view']
  },
  {
    code: 'waiter',
    name: 'Waiter / Waitress',
    description: 'Restaurant/bar order taking and serving',
    permissions: ['pos.order.create', 'pos.order.manage', 'pos.order.serve', 'pos.payment.record']
  },
  {
    code: 'bar_attendant',
    name: 'Bar Attendant',
    description: 'Bar orders and service',
    permissions: ['pos.order.create', 'pos.order.manage', 'pos.order.serve', 'pos.payment.record', 'inventory.view']
  },
  {
    code: 'chef',
    name: 'Chef / Kitchen Staff',
    description: 'Kitchen order preparation',
    permissions: ['kitchen.view', 'kitchen.update', 'inventory.view']
  },
  {
    code: 'storekeeper',
    name: 'Storekeeper',
    description: 'Stores and stock operations',
    permissions: ['inventory.view', 'inventory.receive', 'inventory.issue', 'inventory.transfer', 'inventory.count', 'dashboard.view']
  }
];

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
  hotelCode: z.string().trim().toUpperCase().min(2).max(32).optional()
});
export type LoginInput = z.infer<typeof loginSchema>;

export function formatUGX(amount: number): string {
  return new Intl.NumberFormat('en-UG', {
    style: 'currency',
    currency: 'UGX',
    maximumFractionDigits: 0
  }).format(amount);
}