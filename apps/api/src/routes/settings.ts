import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { hotelSettings, hotels } from '@hms/db';
import type { AppEnv } from '../types';
import { requireAuth, requirePermission } from '../middleware/auth';
import { writeAudit } from '../lib/audit';

const updateSchema = z
  .object({
    hotelName: z.string().trim().min(2).max(120).optional(),
    phone: z.string().trim().max(40).nullable().optional(),
    email: z.string().trim().email().nullable().optional(),
    address: z.string().trim().max(300).nullable().optional(),
    receiptFooter: z.string().trim().max(300).nullable().optional()
  })
  .refine((obj) => Object.values(obj).some((v) => v !== undefined), { message: 'No fields to update' });

export const settingsRoutes = new Hono<AppEnv>();

settingsRoutes.use('*', requireAuth);

settingsRoutes.get('/', requirePermission('settings.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');

  const hotelRows = await db.select().from(hotels).where(eq(hotels.id, auth.hotelId)).limit(1);
  const settingsRows = await db.select().from(hotelSettings).where(eq(hotelSettings.hotelId, auth.hotelId)).limit(1);

  const hotel = hotelRows[0];
  return c.json({
    hotel: hotel ? { id: hotel.id, code: hotel.code, name: hotel.name, status: hotel.status } : null,
    settings: settingsRows[0] ?? null
  });
});

settingsRoutes.patch('/', requirePermission('settings.manage'), zValidator('json', updateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');

  const beforeHotelRows = await db.select().from(hotels).where(eq(hotels.id, auth.hotelId)).limit(1);
  const beforeSettingsRows = await db.select().from(hotelSettings).where(eq(hotelSettings.hotelId, auth.hotelId)).limit(1);

  if (body.hotelName !== undefined) {
    await db.update(hotels).set({ name: body.hotelName, updatedAt: new Date() }).where(eq(hotels.id, auth.hotelId));
  }

  const patch: {
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    receiptFooter?: string | null;
    updatedAt?: Date;
  } = {};
  if (body.phone !== undefined) patch.phone = body.phone;
  if (body.email !== undefined) patch.email = body.email;
  if (body.address !== undefined) patch.address = body.address;
  if (body.receiptFooter !== undefined) patch.receiptFooter = body.receiptFooter;

  if (Object.keys(patch).length > 0) {
    patch.updatedAt = new Date();
    await db.update(hotelSettings).set(patch).where(eq(hotelSettings.hotelId, auth.hotelId));
  }

  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'settings.update',
    entityType: 'hotel_settings',
    entityId: auth.hotelId,
    before: { hotel: beforeHotelRows[0] ?? null, settings: beforeSettingsRows[0] ?? null },
    after: body
  });

  return c.json({ ok: true });
});