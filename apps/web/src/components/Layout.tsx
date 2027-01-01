import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Settings, ScrollText, LogOut, Hotel,
  UtensilsCrossed, Package, Wallet, BookOpen, BedDouble,
  CalendarDays, Users, ShieldCheck, Warehouse, ArrowLeftRight,
  ChefHat, ChevronDown, ChevronRight, BarChart3, Menu, X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

type NavChild = {
  to: string;
  label: string;
  permission: string;
};

type NavGroup = {
  key: string;
  label: string;
  icon: ReactNode;
  /** If defined, group shows when user has this permission OR any child permission */
  permission?: string;
  children: NavChild[];
};

const TOP_LINKS: NavChild[] = [
  { to: '/', label: 'Overview', permission: 'dashboard.view' }
];

const NAV_GROUPS: NavGroup[] = [
  {
    key: 'inventory',
    label: 'Inventory',
    icon: <Package className="h-4 w-4" />,
    permission: 'inventory.view',
    children: [
      { to: '/inventory/products', label: 'Products', permission: 'inventory.view' },
      { to: '/inventory/stock', label: 'Stock & Receiving', permission: 'inventory.view' },
      { to: '/inventory/operations', label: 'Operations', permission: 'inventory.view' },
      { to: '/inventory/recipes', label: 'Recipes', permission: 'inventory.view' },
      { to: '/inventory/setup', label: 'Setup', permission: 'inventory.view' }
    ]
  },
  {
    key: 'pos',
    label: 'Restaurant & POS',
    icon: <UtensilsCrossed className="h-4 w-4" />,
    children: [
      { to: '/pos', label: 'Order Terminal', permission: 'pos.order.create' },
      { to: '/pos/setup', label: 'Menu & Tables', permission: 'pos.order.manage' },
      { to: '/kitchen', label: 'Kitchen Display', permission: 'kitchen.view' }
    ]
  },
  {
    key: 'cashier',
    label: 'Cashier & Till',
    icon: <Wallet className="h-4 w-4" />,
    children: [
      { to: '/till', label: 'Till Sessions & Handovers', permission: 'cashier.till.open' }
    ]
  },
  {
    key: 'accounting',
    label: 'Accounting',
    icon: <BookOpen className="h-4 w-4" />,
    children: [
      { to: '/accounting', label: 'Ledger, Trial Balance & Approvals', permission: 'accounting.view' }
    ]
  },
  {
    key: 'rooms',
    label: 'Front Desk & Rooms',
    icon: <BedDouble className="h-4 w-4" />,
    permission: 'rooms.view',
    children: [
      { to: '/front-desk', label: 'Reservations & Folios', permission: 'rooms.view' },
      { to: '/rooms/setup', label: 'Rooms Setup', permission: 'rooms.view' },
      { to: '/maintenance', label: 'Maintenance', permission: 'rooms.view' }
    ]
  },
  {
    key: 'hr',
    label: 'HR & Payroll',
    icon: <Users className="h-4 w-4" />,
    children: [
      { to: '/employees', label: 'Employees & Departments', permission: 'employees.manage' },
      { to: '/roles', label: 'Roles & Permissions', permission: 'roles.manage' },
      { to: '/payroll', label: 'Payroll', permission: 'payroll.view' }
    ]
  },
  {
    key: 'events',
    label: 'Events & Gardens',
    icon: <CalendarDays className="h-4 w-4" />,
    children: [
      { to: '/events', label: 'Venues & Bookings', permission: 'events.view' }
    ]
  },
    {
    key: 'reports',
    label: 'Reports & Analytics',
    icon: <BarChart3 className="h-4 w-4" />,
    children: [
      { to: '/reports', label: 'Sales, Financial, Stock & Operations', permission: 'reports.view' }
    ]
  },

  {
    key: 'admin',
    label: 'Administration',
    icon: <Settings className="h-4 w-4" />,
    children: [
      { to: '/settings', label: 'Hotel Settings', permission: 'settings.view' },
      { to: '/audit-logs', label: 'Audit Logs', permission: 'audit.view' }
    ]
  }
];

export function Layout({ children }: { children: ReactNode }) {
  const { session, logout, hasPermission } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  // Auto-open the group that contains the current route
  const activeGroupKey = NAV_GROUPS.find((g) =>
    g.children.some((c) => location.pathname === c.to || location.pathname.startsWith(c.to + '/'))
  )?.key;

  const [openKeys, setOpenKeys] = useState<Record<string, boolean>>(() =>
    activeGroupKey ? { [activeGroupKey]: true } : { inventory: true }
  );
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (activeGroupKey) {
      setOpenKeys((prev) => ({ ...prev, [activeGroupKey]: true }));
    }
  }, [activeGroupKey]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  function toggleGroup(key: string) {
    setOpenKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  const visibleGroups = NAV_GROUPS
    .map((g) => ({
      ...g,
      children: g.children.filter((c) => hasPermission(c.permission))
    }))
    .filter((g) => g.children.length > 0 && (!g.permission || hasPermission(g.permission) || g.children.length > 0));

  return (
    <div className="min-h-screen flex bg-slate-50">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside
        className={`w-64 shrink-0 bg-slate-950 text-slate-300 flex flex-col fixed inset-y-0 left-0 z-50 transform transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-5 py-5 border-b border-slate-800 flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-teal-500/20 border border-teal-400/30 flex items-center justify-center">
            <Hotel className="h-4 w-4 text-teal-300" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white truncate">{session?.hotel.name}</div>
            <div className="text-xs text-slate-400">{session?.hotel.code}</div>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="ml-auto lg:hidden text-slate-400 hover:text-white"
            aria-label="Close menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {TOP_LINKS.filter((item) => hasPermission(item.permission)).map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition ${
                  isActive ? 'bg-slate-800 text-white' : 'hover:bg-slate-900 hover:text-slate-100'
                }`
              }
            >
              <LayoutDashboard className="h-4 w-4" />
              {item.label}
            </NavLink>
          ))}

          {visibleGroups.map((group) => {
            const isOpen = !!openKeys[group.key];
            const isChildActive = group.children.some(
              (c) => location.pathname === c.to || location.pathname.startsWith(c.to + '/')
            );
            return (
              <div key={group.key} className="pt-1">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.key)}
                  className={`w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition ${
                    isChildActive ? 'text-white' : 'text-slate-300 hover:bg-slate-900 hover:text-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {group.icon}
                    {group.label}
                  </span>
                  {isOpen ? <ChevronDown className="h-3.5 w-3.5 text-slate-500" /> : <ChevronRight className="h-3.5 w-3.5 text-slate-500" />}
                </button>
                {isOpen && (
                  <div className="mt-1 ml-4 pl-3 border-l border-slate-800 space-y-0.5">
                    {group.children.map((child) => (
                      <NavLink
                        key={child.to}
                        to={child.to}
                        end={child.to === '/inventory/products' || child.to === '/pos'}
                        className={({ isActive }) =>
                          `block rounded-lg px-3 py-1.5 text-[13px] transition ${
                            isActive ? 'bg-slate-800 text-white font-medium' : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100'
                          }`
                        }
                      >
                        {child.label}
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800">
          <div className="px-2 pb-2">
            <div className="text-xs font-medium text-slate-200 truncate">{session?.user.email}</div>
            <div className="text-[11px] text-slate-500 capitalize">{session?.roles.join(', ')}</div>
          </div>
          <button onClick={handleLogout} className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-slate-800 text-slate-300">
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0">
        {!online && (
          <div className="bg-amber-100 text-amber-900 text-xs px-6 py-1">Offline — cached data shown; changes will sync when reconnected.</div>
        )}
        <header className="h-14 border-b border-slate-200 bg-white px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="text-sm text-slate-500 truncate">Hotel Management System</div>
          </div>
          <div className="text-xs text-slate-500 hidden sm:block">Local development</div>
        </header>
        <div className="p-4 sm:p-6 max-w-6xl">{children}</div>
      </main>
    </div>
  );
}