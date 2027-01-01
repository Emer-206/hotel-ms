import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { AppEnv } from './types';
import { withDb } from './middleware/db';
import { authRoutes } from './routes/auth';
import { settingsRoutes } from './routes/settings';
import { auditRoutes } from './routes/audit';
import { departmentRoutes } from './routes/departments';
import { roleRoutes } from './routes/roles';
import { employeeRoutes } from './routes/employees';
import { inventoryRoutes } from './routes/inventory';
import { posRoutes } from './routes/pos';
import { tillRoutes } from './routes/till';
import { accountingRoutes } from './routes/accounting';
import { accommodationRoutes } from './routes/accommodation';
import { payrollRoutes } from './routes/payroll';
import { eventsRoutes } from './routes/events';
import { reportsRoutes } from './routes/reports';
import { maintenanceRoutes } from './routes/maintenance';

const app = new Hono<AppEnv>();

app.use(
  '*',
  cors({
    origin: (origin, c) => {
      const allowed = c.env.WEB_ORIGIN ?? 'http://localhost:5173';
      return origin === allowed ? origin : undefined;
    },
    credentials: true,
    allowHeaders: ['Content-Type'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
  })
);

app.get('/health', (c) => c.json({ ok: true, service: 'hms-api' }));

app.use('/api/*', withDb);

app.route('/api/auth', authRoutes);
app.route('/api/settings', settingsRoutes);
app.route('/api/audit-logs', auditRoutes);
app.route('/api/departments', departmentRoutes);
app.route('/api/roles', roleRoutes);
app.route('/api/employees', employeeRoutes);
app.route('/api/inventory', inventoryRoutes);
app.route('/api/pos', posRoutes);
app.route('/api/till', tillRoutes);
app.route('/api/accounting', accountingRoutes);
app.route('/api/accommodation', accommodationRoutes);
app.route('/api/payroll', payrollRoutes);
app.route('/api/events', eventsRoutes);
app.route('/api/reports', reportsRoutes);
app.route('/api/maintenance', maintenanceRoutes);

app.notFound((c) => c.json({ error: 'Not found' }, 404));

app.onError((err, c) => {
  console.error('Unhandled error', err);
  return c.json({ error: 'Internal server error' }, 500);
});

export default app;