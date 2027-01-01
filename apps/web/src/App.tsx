import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { SettingsPage } from './pages/SettingsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { EmployeesPage } from './pages/EmployeesPage';
import { RolesPage } from './pages/RolesPage';
import { ProductsPage } from './pages/inventory/ProductsPage';
import { StockPage } from './pages/inventory/StockPage';
import { OperationsPage } from './pages/inventory/OperationsPage';
import { SetupPage } from './pages/inventory/SetupPage';
import { RecipesPage } from './pages/inventory/RecipesPage';
import { PosPage } from './pages/pos/PosPage';
import { PosSetupPage } from './pages/pos/PosSetupPage';
import { KitchenPage } from './pages/pos/KitchenPage';
import { TillPage } from './pages/till/TillPage';
import { AccountingPage } from './pages/accounting/AccountingPage';
import { FrontDeskPage } from './pages/accommodation/FrontDeskPage';
import { RoomsSetupPage } from './pages/accommodation/RoomsSetupPage';
import { PayrollPage } from './pages/payroll/PayrollPage';
import { EventsPage } from './pages/events/EventsPage';
import { ReportsPage } from './pages/ReportsPage';
import { MaintenancePage } from './pages/maintenance/MaintenancePage';

function Protected({ children }: { children: ReactNode }) {
  const { session, isLoading } = useAuth();
  if (isLoading) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading…</div>;
  }
  if (!session) return <Navigate to="/login" replace />;
  return <Layout>{children}</Layout>;
}

function PublicOnly({ children }: { children: ReactNode }) {
  const { session, isLoading } = useAuth();
  if (isLoading) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading…</div>;
  }
  if (session) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<PublicOnly><LoginPage /></PublicOnly>} />
          <Route path="/" element={<Protected><DashboardPage /></Protected>} />
          <Route path="/employees" element={<Protected><EmployeesPage /></Protected>} />
          <Route path="/roles" element={<Protected><RolesPage /></Protected>} />
          <Route path="/inventory/products" element={<Protected><ProductsPage /></Protected>} />
          <Route path="/inventory/stock" element={<Protected><StockPage /></Protected>} />
          <Route path="/inventory/operations" element={<Protected><OperationsPage /></Protected>} />
          <Route path="/inventory/recipes" element={<Protected><RecipesPage /></Protected>} />
          <Route path="/inventory/setup" element={<Protected><SetupPage /></Protected>} />
<Route path="/pos" element={<Protected><PosPage /></Protected>} />
<Route path="/pos/setup" element={<Protected><PosSetupPage /></Protected>} />
<Route path="/kitchen" element={<Protected><KitchenPage /></Protected>} />
<Route path="/till" element={<Protected><TillPage /></Protected>} />
<Route path="/accounting" element={<Protected><AccountingPage /></Protected>} />
<Route path="/front-desk" element={<Protected><FrontDeskPage /></Protected>} />
<Route path="/rooms/setup" element={<Protected><RoomsSetupPage /></Protected>} />
<Route path="/payroll" element={<Protected><PayrollPage /></Protected>} />
<Route path="/events" element={<Protected><EventsPage /></Protected>} />
<Route path="/reports" element={<Protected><ReportsPage /></Protected>} />
<Route path="/maintenance" element={<Protected><MaintenancePage /></Protected>} />
          <Route path="/settings" element={<Protected><SettingsPage /></Protected>} />
          <Route path="/audit-logs" element={<Protected><AuditLogsPage /></Protected>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}