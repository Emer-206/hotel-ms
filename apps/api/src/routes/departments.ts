import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, asc, eq } from 'drizzle-orm';
import { departments, employees } from '@hms/db';
import type { AppEnv } from '../types';
import { requireAuth, requirePermission } from '../middleware/auth';
import { writeAudit } from '../lib/audit';

const createSchema = z.object({
  code: z.string().trim().min(2).max(32).transform((s) => s.toUpperCase()),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).nullable().optional()
});

const updateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(300).nullable().optional(),
  isActive: z.boolean().optional()
});

export const departmentRoutes = new Hono<AppEnv>();

departmentRoutes.use('*', requireAuth);

departmentRoutes.get('/', async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const rows = await db
    .select()
    .from(departments)
    .where(eq(departments.hotelId, auth.hotelId))
    .orderBy(asc(departments.name));
  return c.json({ data: rows });
});

departmentRoutes.post('/', requirePermission('employees.manage'), zValidator('json', createSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');

  const existing = await db
    .select({ id: departments.id })
    .from(departments)
    .where(and(eq(departments.hotelId, auth.hotelId), eq(departments.code, body.code)))
    .limit(1);
  if (existing[0]) return c.json({ error: 'A department with that code already exists' }, 409);

  const inserted = await db
    .insert(departments)
    .values({
      hotelId: auth.hotelId,
      code: body.code,
      name: body.name,
      description: body.description ?? null
    })
    .returning();
  const dept = inserted[0]!;

  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'department.create',
    entityType: 'department',
    entityId: dept.id,
    after: dept
  });

  return c.json({ data: dept }, 201);
});

departmentRoutes.patch('/:id', requirePermission('employees.manage'), zValidator('json', updateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');

  const before = await db
    .select()
    .from(departments)
    .where(and(eq(departments.id, id), eq(departments.hotelId, auth.hotelId)))
    .limit(1);
  if (!before[0]) return c.json({ error: 'Department not found' }, 404);

  const patch: { name?: string; description?: string | null; isActive?: boolean } = {};
  if (body.name !== undefined) patch.name = body.name;
  if (body.description !== undefined) patch.description = body.description;
  if (body.isActive !== undefined) patch.isActive = body.isActive;

  if (Object.keys(patch).length > 0) {
    await db.update(departments).set(patch).where(eq(departments.id, id));
  }

  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'department.update',
    entityType: 'department',
    entityId: id,
    before: before[0],
    after: patch
  });

  return c.json({ ok: true });
});

departmentRoutes.delete('/:id', requirePermission('employees.manage'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');

  const before = await db
    .select()
    .from(departments)
    .where(and(eq(departments.id, id), eq(departments.hotelId, auth.hotelId)))
    .limit(1);
  if (!before[0]) return c.json({ error: 'Department not found' }, 404);

  const assigned = await db
    .select({ id: employees.id })
    .from(employees)
    .where(and(eq(employees.hotelId, auth.hotelId), eq(employees.departmentId, id)))
    .limit(1);
  if (assigned[0]) {
    return c.json({ error: 'Cannot delete a department that still has employees assigned. Deactivate it instead.' }, 409);
  }

  await db.delete(departments).where(eq(departments.id, id));

  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'department.delete',
    entityType: 'department',
    entityId: id,
    before: before[0]
  });

  return c.json({ ok: true });
});