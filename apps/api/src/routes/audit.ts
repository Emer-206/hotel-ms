import { Hono } from 'hono';
import { and, desc, eq } from 'drizzle-orm';
import { auditLogs } from '@hms/db';
import type { AppEnv } from '../types';
import { requireAuth, requirePermission } from '../middleware/auth';

export const auditRoutes = new Hono<AppEnv>();

auditRoutes.use('*', requireAuth);

auditRoutes.get('/', requirePermission('audit.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');

  const limitParam = Number(c.req.query('limit') ?? '50');
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(1, Math.trunc(limitParam)), 200) : 50;

  const entityType = c.req.query('entityType');
  const entityId = c.req.query('entityId');
  const action = c.req.query('action');
  const userId = c.req.query('userId');

  const conditions = [eq(auditLogs.hotelId, auth.hotelId)];
  if (entityType) conditions.push(eq(auditLogs.entityType, entityType));
  if (entityId) conditions.push(eq(auditLogs.entityId, entityId));
  if (action) conditions.push(eq(auditLogs.action, action));
  if (userId) conditions.push(eq(auditLogs.userId, userId));

  const rows = await db
    .select()
    .from(auditLogs)
    .where(and(...conditions))
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit);

  return c.json({ data: rows });
});