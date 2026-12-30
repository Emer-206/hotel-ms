import { createMiddleware } from 'hono/factory';
import { getCookie } from 'hono/cookie';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { employees, hotels, rolePermissions, roles, sessions, userRoles, users } from '@hms/db';
import { SESSION_COOKIE, type PermissionCode } from '@hms/shared';
import { sha256Hex } from '../lib/crypto';
import type { AppEnv } from '../types';

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return c.json({ error: 'Not authenticated' }, 401);

  const tokenHash = await sha256Hex(token);
  const db = c.get('db');

  const rows = await db
    .select({
      sessionId: sessions.id,
      userId: users.id,
      email: users.email,
      userActive: users.isActive,
      hotelId: hotels.id,
      hotelCode: hotels.code,
      hotelName: hotels.name,
      hotelStatus: hotels.status
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .innerJoin(hotels, eq(sessions.hotelId, hotels.id))
    .where(and(eq(sessions.tokenHash, tokenHash), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date())))
    .limit(1);

  const row = rows[0];
  if (!row) return c.json({ error: 'Not authenticated' }, 401);
  if (!row.userActive || row.hotelStatus !== 'active') return c.json({ error: 'Account is not active' }, 403);

  const roleRows = await db
    .select({ code: roles.code })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, row.userId));

  const permRows = await db
    .select({ code: rolePermissions.permissionCode })
    .from(userRoles)
    .innerJoin(rolePermissions, eq(userRoles.roleId, rolePermissions.roleId))
    .where(eq(userRoles.userId, row.userId));

  const empRows = await db
    .select({ id: employees.id })
    .from(employees)
    .where(eq(employees.userId, row.userId))
    .limit(1);

  c.set('auth', {
    sessionId: row.sessionId,
    userId: row.userId,
    employeeId: empRows[0]?.id ?? null,
    hotelId: row.hotelId,
    hotelCode: row.hotelCode,
    hotelName: row.hotelName,
    email: row.email,
    roleCodes: roleRows.map((r) => r.code),
    permissions: [...new Set(permRows.map((p) => p.code))]
  });

  await next();
});

export function requirePermission(permission: PermissionCode) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ error: 'Not authenticated' }, 401);
    if (!auth.permissions.includes(permission)) return c.json({ error: 'Forbidden' }, 403);
    await next();
  });
}