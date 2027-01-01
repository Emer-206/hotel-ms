import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, desc, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { maintenanceRequests, rooms, users } from '@hms/db';
import type { AppEnv } from '../types';
import { requireAuth, requirePermission } from '../middleware/auth';
import { writeAudit } from '../lib/audit';
import { BusinessError, nextDocumentNumber } from '../lib/stock';

export const maintenanceRoutes = new Hono<AppEnv>();
maintenanceRoutes.use('*', requireAuth);

const createSchema = z.object({
  roomId: z.string().uuid().nullable().optional(),
  locationText: z.string().trim().max(200).nullable().optional(),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).nullable().optional(),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).optional()
});

const updateSchema = z.object({
  status: z.enum(['open', 'in_progress', 'completed', 'cancelled']).optional(),
  assignedToUserId: z.string().uuid().nullable().optional(),
  technicianNotes: z.string().trim().max(1000).nullable().optional(),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).optional()
});

maintenanceRoutes.get('/requests', requirePermission('rooms.view'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db');
  const status = c.req.query('status');
  const reporter = alias(users, 'reporter');
  const assignee = alias(users, 'assignee');
  const conditions = [eq(maintenanceRequests.hotelId, auth.hotelId)];
  if (status) conditions.push(eq(maintenanceRequests.status, status));

  const rows = await db.select({
    id: maintenanceRequests.id,
    requestNumber: maintenanceRequests.requestNumber,
    roomId: maintenanceRequests.roomId,
    roomNumber: rooms.roomNumber,
    locationText: maintenanceRequests.locationText,
    title: maintenanceRequests.title,
    description: maintenanceRequests.description,
    priority: maintenanceRequests.priority,
    status: maintenanceRequests.status,
    reportedByEmail: reporter.email,
    assignedToUserId: maintenanceRequests.assignedToUserId,
    assignedToEmail: assignee.email,
    technicianNotes: maintenanceRequests.technicianNotes,
    completedAt: maintenanceRequests.completedAt,
    createdAt: maintenanceRequests.createdAt
  }).from(maintenanceRequests)
    .leftJoin(rooms, eq(maintenanceRequests.roomId, rooms.id))
    .leftJoin(reporter, eq(maintenanceRequests.reportedByUserId, reporter.id))
    .leftJoin(assignee, eq(maintenanceRequests.assignedToUserId, assignee.id))
    .where(and(...conditions))
    .orderBy(desc(maintenanceRequests.createdAt))
    .limit(200);

  return c.json({ data: rows });
});

maintenanceRoutes.post('/requests', requirePermission('rooms.configure'), zValidator('json', createSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const body = c.req.valid('json');

  try {
    const result = await db.transaction(async (tx) => {
      if (body.roomId) {
        const r = await tx.select({ id: rooms.id }).from(rooms)
          .where(and(eq(rooms.id, body.roomId), eq(rooms.hotelId, auth.hotelId))).limit(1);
        if (!r[0]) throw new BusinessError('Room not found');
      }
      const requestNumber = await nextDocumentNumber(tx, maintenanceRequests, maintenanceRequests.requestNumber, auth.hotelId, 'MNT');
      const ins = await tx.insert(maintenanceRequests).values({
        hotelId: auth.hotelId,
        requestNumber,
        roomId: body.roomId ?? null,
        locationText: body.locationText ?? null,
        title: body.title,
        description: body.description ?? null,
        priority: body.priority ?? 'normal',
        reportedByUserId: auth.userId
      }).returning();
      return ins[0]!;
    });

    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'maintenance.request.create', entityType: 'maintenance_request',
      entityId: result.id, after: { requestNumber: result.requestNumber, title: body.title }
    });
    return c.json({ data: result }, 201);
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

maintenanceRoutes.patch('/requests/:id', requirePermission('rooms.configure'), zValidator('json', updateSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db');
  const id = c.req.param('id'); const body = c.req.valid('json');

  const before = await db.select().from(maintenanceRequests)
    .where(and(eq(maintenanceRequests.id, id), eq(maintenanceRequests.hotelId, auth.hotelId))).limit(1);
  if (!before[0]) return c.json({ error: 'Maintenance request not found' }, 404);

  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (body.status !== undefined) patch.status = body.status;
  if (body.priority !== undefined) patch.priority = body.priority;
  if (body.assignedToUserId !== undefined) patch.assignedToUserId = body.assignedToUserId;
  if (body.technicianNotes !== undefined) patch.technicianNotes = body.technicianNotes;

  if (body.status === 'completed') {
    patch.completedAt = new Date();
    patch.completedByUserId = auth.userId;
  }

  await db.update(maintenanceRequests).set(patch as any).where(eq(maintenanceRequests.id, id));

  await writeAudit(c, {
    hotelId: auth.hotelId, userId: auth.userId,
    action: 'maintenance.request.update', entityType: 'maintenance_request',
    entityId: id, before: before[0], after: body
  });
  return c.json({ ok: true });
});