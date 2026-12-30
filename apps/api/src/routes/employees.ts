import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { departments, employees, roles, userRoles, users } from '@hms/db';
import type { AppEnv } from '../types';
import { requireAuth, requirePermission } from '../middleware/auth';
import { writeAudit } from '../lib/audit';
import { hashPassword } from '../lib/crypto';

const createEmployeeSchema = z.object({
  employeeNumber: z.string().trim().min(1).max(40),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  phone: z.string().trim().max(40).nullable().optional(),
  position: z.string().trim().max(100).nullable().optional(),
  departmentId: z.string().uuid().nullable().optional(),
  status: z.enum(['active', 'on_leave', 'inactive']).default('active'),
  hiredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  createAccount: z.boolean().optional(),
  email: z.string().trim().toLowerCase().email().optional(),
  password: z.string().min(8).max(200).optional(),
  roleIds: z.array(z.string().uuid()).optional()
});

const updateEmployeeSchema = z.object({
  employeeNumber: z.string().trim().min(1).max(40).optional(),
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  position: z.string().trim().max(100).nullable().optional(),
  departmentId: z.string().uuid().nullable().optional(),
  status: z.enum(['active', 'on_leave', 'inactive']).optional(),
  hiredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()
});

const createAccountSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(200),
  roleIds: z.array(z.string().uuid()).optional()
});

const updateAccountSchema = z.object({
  isActive: z.boolean().optional(),
  roleIds: z.array(z.string().uuid()).optional()
});

const resetPasswordSchema = z.object({
  password: z.string().min(8).max(200)
});

export const employeeRoutes = new Hono<AppEnv>();

employeeRoutes.use('*', requireAuth);

employeeRoutes.get('/', requirePermission('employees.manage'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');

  const rows = await db
    .select({
      id: employees.id,
      employeeNumber: employees.employeeNumber,
      firstName: employees.firstName,
      lastName: employees.lastName,
      phone: employees.phone,
      position: employees.position,
      status: employees.status,
      hiredAt: employees.hiredAt,
      departmentId: employees.departmentId,
      departmentName: departments.name,
      userId: users.id,
      userEmail: users.email,
      userIsActive: users.isActive,
      userLastLoginAt: users.lastLoginAt
    })
    .from(employees)
    .leftJoin(departments, eq(employees.departmentId, departments.id))
    .leftJoin(users, eq(employees.userId, users.id))
    .where(eq(employees.hotelId, auth.hotelId))
    .orderBy(employees.employeeNumber);

  const hotelUserIds = rows.map((r) => r.userId).filter((id): id is string => Boolean(id));
  const rolesByUser = new Map<string, { id: string; code: string; name: string }[]>();

  if (hotelUserIds.length > 0) {
    const roleRows = await db
      .select({ userId: userRoles.userId, roleId: roles.id, code: roles.code, name: roles.name })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(and(eq(roles.hotelId, auth.hotelId), inArray(userRoles.userId, hotelUserIds)));

    for (const r of roleRows) {
      const list = rolesByUser.get(r.userId) ?? [];
      list.push({ id: r.roleId, code: r.code, name: r.name });
      rolesByUser.set(r.userId, list);
    }
  }

  return c.json({
    data: rows.map((r) => ({
      ...r,
      roles: r.userId ? (rolesByUser.get(r.userId) ?? []) : []
    }))
  });
});

employeeRoutes.post('/', requirePermission('employees.manage'), zValidator('json', createEmployeeSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');

  if (body.departmentId) {
    const dept = await db
      .select({ id: departments.id })
      .from(departments)
      .where(and(eq(departments.id, body.departmentId), eq(departments.hotelId, auth.hotelId)))
      .limit(1);
    if (!dept[0]) return c.json({ error: 'Department not found' }, 400);
  }

  const existingNum = await db
    .select({ id: employees.id })
    .from(employees)
    .where(and(eq(employees.hotelId, auth.hotelId), eq(employees.employeeNumber, body.employeeNumber)))
    .limit(1);
  if (existingNum[0]) return c.json({ error: 'Employee number already exists' }, 409);

  if (body.createAccount) {
    if (!body.email || !body.password) {
      return c.json({ error: 'Email and password are required when creating a login account' }, 400);
    }
    if ((body.roleIds?.length ?? 0) > 0 && !auth.permissions.includes('roles.manage')) {
      return c.json({ error: 'Assigning roles requires roles.manage permission' }, 403);
    }
    const existingEmail = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.hotelId, auth.hotelId), eq(users.email, body.email)))
      .limit(1);
    if (existingEmail[0]) return c.json({ error: 'Email already in use' }, 409);
  }

  let validRoleIds: string[] = [];
  if (body.createAccount && body.roleIds && body.roleIds.length > 0) {
    const rows = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.hotelId, auth.hotelId), inArray(roles.id, body.roleIds)));
    validRoleIds = rows.map((r) => r.id);
  }

  const created = await db.transaction(async (tx) => {
    let userId: string | null = null;

    if (body.createAccount && body.email && body.password) {
      const passwordHash = await hashPassword(body.password);
      const insertedUser = await tx
        .insert(users)
        .values({
          hotelId: auth.hotelId,
          email: body.email,
          passwordHash,
          isActive: true,
          mustChangePassword: true
        })
        .returning();
      userId = insertedUser[0]!.id;

      if (validRoleIds.length > 0) {
        await tx
          .insert(userRoles)
          .values(validRoleIds.map((roleId) => ({ userId: userId!, roleId })))
          .onConflictDoNothing();
      }
    }

    const insertedEmp = await tx
      .insert(employees)
      .values({
        hotelId: auth.hotelId,
        userId,
        employeeNumber: body.employeeNumber,
        firstName: body.firstName,
        lastName: body.lastName,
        phone: body.phone ?? null,
        position: body.position ?? null,
        departmentId: body.departmentId ?? null,
        status: body.status,
        hiredAt: body.hiredAt ?? null
      })
      .returning();

    return insertedEmp[0]!;
  });

  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'employee.create',
    entityType: 'employee',
    entityId: created.id,
    after: { ...created, accountCreated: Boolean(body.createAccount), roleIds: validRoleIds }
  });

  return c.json({ data: created }, 201);
});

employeeRoutes.patch('/:id', requirePermission('employees.manage'), zValidator('json', updateEmployeeSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');

  const beforeRows = await db
    .select()
    .from(employees)
    .where(and(eq(employees.id, id), eq(employees.hotelId, auth.hotelId)))
    .limit(1);
  const before = beforeRows[0];
  if (!before) return c.json({ error: 'Employee not found' }, 404);

  if (body.departmentId) {
    const dept = await db
      .select({ id: departments.id })
      .from(departments)
      .where(and(eq(departments.id, body.departmentId), eq(departments.hotelId, auth.hotelId)))
      .limit(1);
    if (!dept[0]) return c.json({ error: 'Department not found' }, 400);
  }

  if (body.employeeNumber && body.employeeNumber !== before.employeeNumber) {
    const dup = await db
      .select({ id: employees.id })
      .from(employees)
      .where(and(eq(employees.hotelId, auth.hotelId), eq(employees.employeeNumber, body.employeeNumber)))
      .limit(1);
    if (dup[0]) return c.json({ error: 'Employee number already exists' }, 409);
  }

  const patch: Record<string, unknown> = { updatedAt: new Date() };
  for (const key of [
    'employeeNumber',
    'firstName',
    'lastName',
    'phone',
    'position',
    'departmentId',
    'status',
    'hiredAt'
  ] as const) {
    if (body[key] !== undefined) patch[key] = body[key];
  }

  await db.update(employees).set(patch).where(eq(employees.id, id));

  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'employee.update',
    entityType: 'employee',
    entityId: id,
    before,
    after: body
  });

  return c.json({ ok: true });
});

employeeRoutes.post('/:id/account', requirePermission('employees.manage'), zValidator('json', createAccountSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');

  const empRows = await db
    .select()
    .from(employees)
    .where(and(eq(employees.id, id), eq(employees.hotelId, auth.hotelId)))
    .limit(1);
  const emp = empRows[0];
  if (!emp) return c.json({ error: 'Employee not found' }, 404);
  if (emp.userId) return c.json({ error: 'Employee already has a login account' }, 409);

  if ((body.roleIds?.length ?? 0) > 0 && !auth.permissions.includes('roles.manage')) {
    return c.json({ error: 'Assigning roles requires roles.manage permission' }, 403);
  }

  const existingEmail = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.hotelId, auth.hotelId), eq(users.email, body.email)))
    .limit(1);
  if (existingEmail[0]) return c.json({ error: 'Email already in use' }, 409);

  let validRoleIds: string[] = [];
  if (body.roleIds && body.roleIds.length > 0) {
    const rows = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.hotelId, auth.hotelId), inArray(roles.id, body.roleIds)));
    validRoleIds = rows.map((r) => r.id);
  }

  const newUser = await db.transaction(async (tx) => {
    const passwordHash = await hashPassword(body.password);
    const insertedUser = await tx
      .insert(users)
      .values({
        hotelId: auth.hotelId,
        email: body.email,
        passwordHash,
        isActive: true,
        mustChangePassword: true
      })
      .returning();
    const user = insertedUser[0]!;

    if (validRoleIds.length > 0) {
      await tx
        .insert(userRoles)
        .values(validRoleIds.map((roleId) => ({ userId: user.id, roleId })))
        .onConflictDoNothing();
    }

    await tx.update(employees).set({ userId: user.id, updatedAt: new Date() }).where(eq(employees.id, id));

    return user;
  });

  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'employee.account.create',
    entityType: 'employee',
    entityId: id,
    after: { userId: newUser.id, email: newUser.email, roleIds: validRoleIds }
  });

  return c.json({ data: { userId: newUser.id, email: newUser.email } }, 201);
});

employeeRoutes.patch('/:id/account', requirePermission('employees.manage'), zValidator('json', updateAccountSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');

  const empRows = await db
    .select()
    .from(employees)
    .where(and(eq(employees.id, id), eq(employees.hotelId, auth.hotelId)))
    .limit(1);
  const emp = empRows[0];
  if (!emp) return c.json({ error: 'Employee not found' }, 404);
  if (!emp.userId) return c.json({ error: 'Employee has no login account' }, 400);

  if (body.roleIds !== undefined && !auth.permissions.includes('roles.manage')) {
    return c.json({ error: 'Changing roles requires roles.manage permission' }, 403);
  }

  await db.transaction(async (tx) => {
    if (body.isActive !== undefined) {
      await tx
        .update(users)
        .set({ isActive: body.isActive, updatedAt: new Date() })
        .where(and(eq(users.id, emp.userId!), eq(users.hotelId, auth.hotelId)));
    }

    if (body.roleIds !== undefined) {
      let validRoleIds: string[] = [];
      if (body.roleIds.length > 0) {
        const rows = await tx
          .select({ id: roles.id })
          .from(roles)
          .where(and(eq(roles.hotelId, auth.hotelId), inArray(roles.id, body.roleIds)));
        validRoleIds = rows.map((r) => r.id);
      }
      await tx.delete(userRoles).where(eq(userRoles.userId, emp.userId!));
      if (validRoleIds.length > 0) {
        await tx
          .insert(userRoles)
          .values(validRoleIds.map((roleId) => ({ userId: emp.userId!, roleId })))
          .onConflictDoNothing();
      }
    }
  });

  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'employee.account.update',
    entityType: 'employee',
    entityId: id,
    after: body
  });

  return c.json({ ok: true });
});

employeeRoutes.post(
  '/:id/account/reset-password',
  requirePermission('employees.manage'),
  zValidator('json', resetPasswordSchema),
  async (c) => {
    const auth = c.get('auth');
    const db = c.get('db');
    const id = c.req.param('id');
    const body = c.req.valid('json');

    const empRows = await db
      .select()
      .from(employees)
      .where(and(eq(employees.id, id), eq(employees.hotelId, auth.hotelId)))
      .limit(1);
    const emp = empRows[0];
    if (!emp) return c.json({ error: 'Employee not found' }, 404);
    if (!emp.userId) return c.json({ error: 'Employee has no login account' }, 400);

    const passwordHash = await hashPassword(body.password);
    await db
      .update(users)
      .set({ passwordHash, mustChangePassword: true, updatedAt: new Date() })
      .where(and(eq(users.id, emp.userId), eq(users.hotelId, auth.hotelId)));

    await writeAudit(c, {
      hotelId: auth.hotelId,
      userId: auth.userId,
      action: 'employee.password.reset',
      entityType: 'employee',
      entityId: id
    });

    return c.json({ ok: true });
  }
);