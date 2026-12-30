import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { and, eq } from 'drizzle-orm';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { hotels, rolePermissions, roles, sessions, userRoles, users } from '@hms/db';
import { SESSION_COOKIE, loginSchema } from '@hms/shared';
import type { AppEnv } from '../types';
import { randomToken, sha256Hex, verifyPassword } from '../lib/crypto';
import { writeAudit } from '../lib/audit';
import { requireAuth } from '../middleware/auth';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const authRoutes = new Hono<AppEnv>();

authRoutes.post('/login', zValidator('json', loginSchema), async (c) => {
  const body = c.req.valid('json');
  const db = c.get('db');

  const rows = await db
    .select({
      userId: users.id,
      hotelId: users.hotelId,
      email: users.email,
      passwordHash: users.passwordHash,
      isActive: users.isActive,
      hotelCode: hotels.code,
      hotelName: hotels.name,
      hotelStatus: hotels.status
    })
    .from(users)
    .innerJoin(hotels, eq(users.hotelId, hotels.id))
    .where(
      body.hotelCode
        ? and(eq(users.email, body.email), eq(hotels.code, body.hotelCode))
        : eq(users.email, body.email)
    );

  if (rows.length === 0) {
    await writeAudit(c, { action: 'auth.login_failed', meta: { email: body.email, reason: 'unknown_user' } });
    return c.json({ error: 'Invalid email or password' }, 401);
  }
  if (rows.length > 1) {
    return c.json({ error: 'Multiple accounts use this email. Provide a hotel code.' }, 400);
  }

  const user = rows[0]!;
  if (!user.isActive || user.hotelStatus !== 'active') {
    await writeAudit(c, { hotelId: user.hotelId, userId: user.userId, action: 'auth.login_failed', meta: { reason: 'inactive' } });
    return c.json({ error: 'Invalid email or password' }, 401);
  }

  const valid = await verifyPassword(body.password, user.passwordHash);
  if (!valid) {
    await writeAudit(c, { hotelId: user.hotelId, userId: user.userId, action: 'auth.login_failed', meta: { reason: 'bad_password' } });
    return c.json({ error: 'Invalid email or password' }, 401);
  }

  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    hotelId: user.hotelId,
    userId: user.userId,
    tokenHash,
    expiresAt,
    ip: c.req.header('cf-connecting-ip') ?? null,
    userAgent: c.req.header('user-agent') ?? null
  });

  await db.update(users).set({ lastLoginAt: new Date(), updatedAt: new Date() }).where(eq(users.id, user.userId));

  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: c.env.ENVIRONMENT === 'production',
    path: '/',
    maxAge: SESSION_TTL_MS / 1000
  });

  const roleRows = await db
    .select({ code: roles.code })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, user.userId));

  const permRows = await db
    .select({ code: rolePermissions.permissionCode })
    .from(userRoles)
    .innerJoin(rolePermissions, eq(userRoles.roleId, rolePermissions.roleId))
    .where(eq(userRoles.userId, user.userId));

  await writeAudit(c, { hotelId: user.hotelId, userId: user.userId, action: 'auth.login' });

  return c.json({
    user: { id: user.userId, email: user.email },
    hotel: { id: user.hotelId, code: user.hotelCode, name: user.hotelName },
    roles: roleRows.map((r) => r.code),
    permissions: [...new Set(permRows.map((p) => p.code))]
  });
});

authRoutes.post('/logout', requireAuth, async (c) => {
  const token = getCookie(c, SESSION_COOKIE);
  const auth = c.get('auth');
  const db = c.get('db');

  if (token) {
    const tokenHash = await sha256Hex(token);
    await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
  }
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
  await writeAudit(c, { hotelId: auth.hotelId, userId: auth.userId, action: 'auth.logout' });
  return c.json({ ok: true });
});

authRoutes.get('/me', requireAuth, async (c) => {
  const auth = c.get('auth');
  return c.json({
    user: { id: auth.userId, email: auth.email, employeeId: auth.employeeId },
    hotel: { id: auth.hotelId, code: auth.hotelCode, name: auth.hotelName },
    roles: auth.roleCodes,
    permissions: auth.permissions
  });
});