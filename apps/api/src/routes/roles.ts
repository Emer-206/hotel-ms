import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { permissions, rolePermissions, roles, userRoles } from '@hms/db';
import type { AppEnv } from '../types';
import { requireAuth, requirePermission } from '../middleware/auth';
import { writeAudit } from '../lib/audit';

const createSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .transform((s) => s.toUpperCase())
    .refine((s) => /^[A-Z0-9_]+$/.test(s), { message: 'Code must be A-Z, 0-9 or underscore' }),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).nullable().optional(),
  permissions: z.array(z.string()).default([])
});

const updateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(300).nullable().optional(),
  permissions: z.array(z.string()).optional()
});

export const roleRoutes = new Hono<AppEnv>();

roleRoutes.use('*', requireAuth);

// Allow employees.manage to read roles (for dropdowns), but only roles.manage to mutate
roleRoutes.get('/', async (c, next) => {
  const auth = c.get('auth');
  if (!auth.permissions.includes('roles.manage') && !auth.permissions.includes('employees.manage')) {
    return c.json({ error: 'Forbidden' }, 403);
  }
  await next();
}, async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');

  const roleRows = await db
    .select()
    .from(roles)
    .where(eq(roles.hotelId, auth.hotelId))
    .orderBy(asc(roles.name));

  if (roleRows.length === 0) return c.json({ data: [] });

  const roleIds = roleRows.map((r) => r.id);
  const permRows = await db
    .select({ roleId: rolePermissions.roleId, code: rolePermissions.permissionCode })
    .from(rolePermissions)
    .where(inArray(rolePermissions.roleId, roleIds));

  const userCountRows = await db
    .select({ roleId: userRoles.roleId, count: sql<number>`count(*)::int` })
    .from(userRoles)
    .where(inArray(userRoles.roleId, roleIds))
    .groupBy(userRoles.roleId);

  const permsByRole = new Map<string, string[]>();
  for (const row of permRows) {
    const list = permsByRole.get(row.roleId) ?? [];
    list.push(row.code);
    permsByRole.set(row.roleId, list);
  }
  const countByRole = new Map<string, number>();
  for (const row of userCountRows) countByRole.set(row.roleId, row.count);

  return c.json({
    data: roleRows.map((r) => ({
      ...r,
      permissions: permsByRole.get(r.id) ?? [],
      assignedUsers: countByRole.get(r.id) ?? 0
    }))
  });
});

roleRoutes.get('/permissions', async (c, next) => {
  const auth = c.get('auth');
  if (!auth.permissions.includes('roles.manage')) return c.json({ error: 'Forbidden' }, 403);
  await next();
}, async (c) => {
  const db = c.get('db');
  const rows = await db.select().from(permissions).orderBy(asc(permissions.module), asc(permissions.code));
  return c.json({ data: rows });
});

roleRoutes.post('/', requirePermission('roles.manage'), zValidator('json', createSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');

  const existing = await db
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.hotelId, auth.hotelId), eq(roles.code, body.code)))
    .limit(1);
  if (existing[0]) return c.json({ error: 'A role with that code already exists' }, 409);

  let validPerms: string[] = [];
  if (body.permissions.length > 0) {
    const rows = await db
      .select({ code: permissions.code })
      .from(permissions)
      .where(inArray(permissions.code, body.permissions));
    validPerms = rows.map((r) => r.code);
  }

  const inserted = await db
    .insert(roles)
    .values({
      hotelId: auth.hotelId,
      code: body.code,
      name: body.name,
      description: body.description ?? null,
      isSystem: false
    })
    .returning();
  const role = inserted[0]!;

  if (validPerms.length > 0) {
    await db
      .insert(rolePermissions)
      .values(validPerms.map((code) => ({ roleId: role.id, permissionCode: code })))
      .onConflictDoNothing();
  }

  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'role.create',
    entityType: 'role',
    entityId: role.id,
    after: { ...role, permissions: validPerms }
  });

  return c.json({ data: { ...role, permissions: validPerms, assignedUsers: 0 } }, 201);
});

roleRoutes.patch('/:id', requirePermission('roles.manage'), zValidator('json', updateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');

  const beforeRows = await db
    .select()
    .from(roles)
    .where(and(eq(roles.id, id), eq(roles.hotelId, auth.hotelId)))
    .limit(1);
  if (!beforeRows[0]) return c.json({ error: 'Role not found' }, 404);

  const patch: { name?: string; description?: string | null } = {};
  if (body.name !== undefined) patch.name = body.name;
  if (body.description !== undefined) patch.description = body.description;

  await db.transaction(async (tx) => {
    if (Object.keys(patch).length > 0) {
      await tx.update(roles).set(patch).where(eq(roles.id, id));
    }

    if (body.permissions !== undefined) {
      let validPerms: string[] = [];
      if (body.permissions.length > 0) {
        const rows = await tx
          .select({ code: permissions.code })
          .from(permissions)
          .where(inArray(permissions.code, body.permissions));
        validPerms = rows.map((r) => r.code);
      }
      await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, id));
      if (validPerms.length > 0) {
        await tx
          .insert(rolePermissions)
          .values(validPerms.map((code) => ({ roleId: id, permissionCode: code })))
          .onConflictDoNothing();
      }
    }
  });

  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'role.update',
    entityType: 'role',
    entityId: id,
    before: beforeRows[0],
    after: body
  });

  return c.json({ ok: true });
});

roleRoutes.delete('/:id', requirePermission('roles.manage'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');

  const beforeRows = await db
    .select()
    .from(roles)
    .where(and(eq(roles.id, id), eq(roles.hotelId, auth.hotelId)))
    .limit(1);
  const role = beforeRows[0];
  if (!role) return c.json({ error: 'Role not found' }, 404);
  if (role.isSystem) return c.json({ error: 'System roles cannot be deleted' }, 409);

  const assigned = await db.select({ userId: userRoles.userId }).from(userRoles).where(eq(userRoles.roleId, id)).limit(1);
  if (assigned[0]) return c.json({ error: 'Cannot delete a role currently assigned to users' }, 409);

  await db.delete(roles).where(eq(roles.id, id));

  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'role.delete',
    entityType: 'role',
    entityId: id,
    before: role
  });

  return c.json({ ok: true });
});