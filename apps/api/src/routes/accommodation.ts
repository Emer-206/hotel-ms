import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, asc, desc, eq, gt, ilike, inArray, lt, or, sql } from 'drizzle-orm';
import {
  buildings, cashHandovers, checkIns, checkOuts, floors, folioPayments,
  guestCharges, guestFolios, guests, reservationRooms, reservations,
  roomCategories, rooms, tillSessions, tillTransactions
} from '@hms/db';
import { postJournalEntry } from '@hms/accounting';
import type { AppEnv } from '../types';
import { requireAuth, requirePermission } from '../middleware/auth';
import { writeAudit } from '../lib/audit';
import { BusinessError, nextDocumentNumber } from '../lib/stock';

export const accommodationRoutes = new Hono<AppEnv>();
accommodationRoutes.use('*', requireAuth);

// ---------- Setup ----------
const buildingSchema = z.object({
  code: z.string().trim().min(1).max(20).transform((s) => s.toUpperCase()),
  name: z.string().trim().min(1).max(100)
});
accommodationRoutes.get('/buildings', requirePermission('rooms.view'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db');
  const rows = await db.select().from(buildings).where(eq(buildings.hotelId, auth.hotelId)).orderBy(asc(buildings.name));
  return c.json({ data: rows });
});
accommodationRoutes.post('/buildings', requirePermission('rooms.configure'), zValidator('json', buildingSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const body = c.req.valid('json');
  const dup = await db.select({ id: buildings.id }).from(buildings)
    .where(and(eq(buildings.hotelId, auth.hotelId), eq(buildings.code, body.code))).limit(1);
  if (dup[0]) return c.json({ error: 'Building code exists' }, 409);
  const ins = await db.insert(buildings).values({ hotelId: auth.hotelId, code: body.code, name: body.name }).returning();
  return c.json({ data: ins[0] }, 201);
});

const floorSchema = z.object({
  buildingId: z.string().uuid(),
  level: z.number().int().min(-5).max(100),
  name: z.string().trim().min(1).max(100)
});
accommodationRoutes.get('/floors', requirePermission('rooms.view'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db');
  const rows = await db.select({
    id: floors.id, buildingId: floors.buildingId, buildingName: buildings.name,
    level: floors.level, name: floors.name, isActive: floors.isActive
  }).from(floors)
    .innerJoin(buildings, eq(floors.buildingId, buildings.id))
    .where(eq(floors.hotelId, auth.hotelId))
    .orderBy(asc(buildings.name), asc(floors.level));
  return c.json({ data: rows });
});
accommodationRoutes.post('/floors', requirePermission('rooms.configure'), zValidator('json', floorSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const body = c.req.valid('json');
  const b = await db.select({ id: buildings.id }).from(buildings)
    .where(and(eq(buildings.id, body.buildingId), eq(buildings.hotelId, auth.hotelId))).limit(1);
  if (!b[0]) return c.json({ error: 'Building not found' }, 400);
  const dup = await db.select({ id: floors.id }).from(floors)
    .where(and(eq(floors.hotelId, auth.hotelId), eq(floors.buildingId, body.buildingId), eq(floors.level, body.level))).limit(1);
  if (dup[0]) return c.json({ error: 'Floor level exists for building' }, 409);
  const ins = await db.insert(floors).values({ hotelId: auth.hotelId, buildingId: body.buildingId, level: body.level, name: body.name }).returning();
  return c.json({ data: ins[0] }, 201);
});

const categorySchema = z.object({
  code: z.string().trim().min(1).max(20).transform((s) => s.toUpperCase()),
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(300).nullable().optional(),
  baseRate: z.number().nonnegative()
});
accommodationRoutes.get('/room-categories', requirePermission('rooms.view'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db');
  const rows = await db.select().from(roomCategories).where(eq(roomCategories.hotelId, auth.hotelId)).orderBy(asc(roomCategories.name));
  return c.json({ data: rows.map((r: any) => ({ ...r, baseRate: Number(r.baseRate) })) });
});
accommodationRoutes.post('/room-categories', requirePermission('rooms.configure'), zValidator('json', categorySchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const body = c.req.valid('json');
  const dup = await db.select({ id: roomCategories.id }).from(roomCategories)
    .where(and(eq(roomCategories.hotelId, auth.hotelId), eq(roomCategories.code, body.code))).limit(1);
  if (dup[0]) return c.json({ error: 'Category code exists' }, 409);
  const ins = await db.insert(roomCategories).values({
    hotelId: auth.hotelId, code: body.code, name: body.name,
    description: body.description ?? null, baseRate: body.baseRate.toFixed(2)
  }).returning();
  return c.json({ data: ins[0] }, 201);
});

const roomSchema = z.object({
  buildingId: z.string().uuid(),
  floorId: z.string().uuid(),
  categoryId: z.string().uuid(),
  roomNumber: z.string().trim().min(1).max(20),
  rateOverride: z.number().nonnegative().nullable().optional(),
  status: z.enum(['available', 'reserved', 'occupied', 'cleaning', 'maintenance', 'inactive']).optional()
});
accommodationRoutes.get('/rooms', requirePermission('rooms.view'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db');
  const rows = await db.select({
    id: rooms.id, buildingId: rooms.buildingId, buildingName: buildings.name,
    floorId: rooms.floorId, floorName: floors.name, categoryId: rooms.categoryId,
    categoryName: roomCategories.name, baseRate: roomCategories.baseRate,
    roomNumber: rooms.roomNumber, rateOverride: rooms.rateOverride,
    status: rooms.status, isActive: rooms.isActive
  }).from(rooms)
    .innerJoin(buildings, eq(rooms.buildingId, buildings.id))
    .innerJoin(floors, eq(rooms.floorId, floors.id))
    .innerJoin(roomCategories, eq(rooms.categoryId, roomCategories.id))
    .where(eq(rooms.hotelId, auth.hotelId))
    .orderBy(asc(rooms.roomNumber));
  return c.json({
    data: rows.map((r: any) => ({
      ...r,
      baseRate: Number(r.baseRate),
      rateOverride: r.rateOverride != null ? Number(r.rateOverride) : null,
      effectiveRate: r.rateOverride != null ? Number(r.rateOverride) : Number(r.baseRate)
    }))
  });
});
accommodationRoutes.post('/rooms', requirePermission('rooms.configure'), zValidator('json', roomSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const body = c.req.valid('json');
  const dup = await db.select({ id: rooms.id }).from(rooms)
    .where(and(eq(rooms.hotelId, auth.hotelId), eq(rooms.roomNumber, body.roomNumber))).limit(1);
  if (dup[0]) return c.json({ error: 'Room number exists' }, 409);
  for (const [id, tbl, label] of [
    [body.buildingId, buildings, 'Building'], [body.floorId, floors, 'Floor'], [body.categoryId, roomCategories, 'Category']
  ] as const) {
    const r = await db.select({ id: (tbl as any).id }).from(tbl as any)
      .where(and(eq((tbl as any).id, id), eq((tbl as any).hotelId, auth.hotelId))).limit(1);
    if (!r[0]) return c.json({ error: `${label} not found` }, 400);
  }
  const ins = await db.insert(rooms).values({
    hotelId: auth.hotelId, buildingId: body.buildingId, floorId: body.floorId,
    categoryId: body.categoryId, roomNumber: body.roomNumber,
    rateOverride: body.rateOverride != null ? body.rateOverride.toFixed(2) : null,
    status: body.status ?? 'available'
  }).returning();
  return c.json({ data: ins[0] }, 201);
});
const roomUpdateSchema = roomSchema.partial().extend({ isActive: z.boolean().optional() });
accommodationRoutes.patch('/rooms/:id', requirePermission('rooms.configure'), zValidator('json', roomUpdateSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id'); const body = c.req.valid('json');
  const before = await db.select().from(rooms).where(and(eq(rooms.id, id), eq(rooms.hotelId, auth.hotelId))).limit(1);
  if (!before[0]) return c.json({ error: 'Room not found' }, 404);
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  for (const k of ['roomNumber', 'status', 'isActive', 'buildingId', 'floorId', 'categoryId'] as const) {
    if (body[k] !== undefined) patch[k] = body[k];
  }
  if (body.rateOverride !== undefined) patch.rateOverride = body.rateOverride != null ? body.rateOverride.toFixed(2) : null;
  await db.update(rooms).set(patch as any).where(eq(rooms.id, id));
  return c.json({ ok: true });
});

// ---------- Guests ----------
const guestSchema = z.object({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(40).nullable().optional(),
  email: z.string().trim().email().nullable().optional(),
  idNumber: z.string().trim().max(60).nullable().optional(),
  nationality: z.string().trim().max(60).nullable().optional(),
  address: z.string().trim().max(300).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional()
});
accommodationRoutes.get('/guests', requirePermission('rooms.view'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const q = c.req.query('search');
  const conditions = [eq(guests.hotelId, auth.hotelId)];
  if (q) {
    const like = `%${q}%`;
    conditions.push(or(ilike(guests.firstName, like), ilike(guests.lastName, like), ilike(guests.phone, like))!);
  }
  const rows = await db.select().from(guests).where(and(...conditions)).orderBy(asc(guests.lastName)).limit(200);
  return c.json({ data: rows });
});
accommodationRoutes.post('/guests', requirePermission('rooms.reserve'), zValidator('json', guestSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const body = c.req.valid('json');
  const ins = await db.insert(guests).values({
    hotelId: auth.hotelId, firstName: body.firstName, lastName: body.lastName,
    phone: body.phone ?? null, email: body.email ?? null, idNumber: body.idNumber ?? null,
    nationality: body.nationality ?? null, address: body.address ?? null, notes: body.notes ?? null
  }).returning();
  await writeAudit(c, { hotelId: auth.hotelId, userId: auth.userId, action: 'rooms.guest.create', entityType: 'guest', entityId: ins[0]!.id });
  return c.json({ data: ins[0] }, 201);
});

// ---------- Reservations ----------
const reservationRoomSchema = z.object({ roomId: z.string().uuid(), nightlyRate: z.number().nonnegative().optional() });
const reservationCreateSchema = z.object({
  guestId: z.string().uuid(),
  checkInDate: z.string().datetime(),
  checkOutDate: z.string().datetime(),
  adults: z.number().int().positive().optional(),
  children: z.number().int().nonnegative().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  rooms: z.array(reservationRoomSchema).min(1)
});

accommodationRoutes.get('/reservations', requirePermission('rooms.view'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db');
  const status = c.req.query('status');
  const conditions = [eq(reservations.hotelId, auth.hotelId)];
  if (status) conditions.push(eq(reservations.status, status));
  const rows = await db.select({
    id: reservations.id, reservationNumber: reservations.reservationNumber,
    guestId: reservations.guestId,
    guestName: sql<string>`${guests.firstName} || ' ' || ${guests.lastName}`,
    guestPhone: guests.phone,
    status: reservations.status,
    checkInDate: reservations.checkInDate, checkOutDate: reservations.checkOutDate,
    roomTotal: reservations.roomTotal, chargesTotal: reservations.chargesTotal,
    paidTotal: reservations.paidTotal, balanceDue: reservations.balanceDue,
    createdAt: reservations.createdAt
  }).from(reservations)
    .innerJoin(guests, eq(reservations.guestId, guests.id))
    .where(and(...conditions))
    .orderBy(desc(reservations.createdAt)).limit(200);
  return c.json({
    data: rows.map((r: any) => ({
      ...r,
      roomTotal: Number(r.roomTotal), chargesTotal: Number(r.chargesTotal),
      paidTotal: Number(r.paidTotal), balanceDue: Number(r.balanceDue)
    }))
  });
});

accommodationRoutes.get('/reservations/:id', requirePermission('rooms.view'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id');
  const resRows = await db.select({
    id: reservations.id, reservationNumber: reservations.reservationNumber,
    guestId: reservations.guestId, guestName: sql<string>`${guests.firstName} || ' ' || ${guests.lastName}`,
    guestPhone: guests.phone, guestEmail: guests.email,
    status: reservations.status, checkInDate: reservations.checkInDate, checkOutDate: reservations.checkOutDate,
    adults: reservations.adults, children: reservations.children, notes: reservations.notes,
    roomTotal: reservations.roomTotal, chargesTotal: reservations.chargesTotal,
    depositTotal: reservations.depositTotal, paidTotal: reservations.paidTotal,
    balanceDue: reservations.balanceDue, createdAt: reservations.createdAt
  }).from(reservations)
    .innerJoin(guests, eq(reservations.guestId, guests.id))
    .where(and(eq(reservations.id, id), eq(reservations.hotelId, auth.hotelId))).limit(1);
  if (!resRows[0]) return c.json({ error: 'Reservation not found' }, 404);

  const rrRows = await db.select({
    id: reservationRooms.id, roomId: reservationRooms.roomId, roomNumber: rooms.roomNumber,
    categoryName: roomCategories.name, nightlyRate: reservationRooms.nightlyRate,
    nights: reservationRooms.nights, lineTotal: reservationRooms.lineTotal
  }).from(reservationRooms)
    .innerJoin(rooms, eq(reservationRooms.roomId, rooms.id))
    .leftJoin(roomCategories, eq(rooms.categoryId, roomCategories.id))
    .where(eq(reservationRooms.reservationId, id));

  const folioRows = await db.select().from(guestFolios).where(eq(guestFolios.reservationId, id)).limit(1);
  const charges = await db.select().from(guestCharges).where(eq(guestCharges.reservationId, id)).orderBy(asc(guestCharges.chargeDate));
  const payments = await db.select().from(folioPayments).where(eq(folioPayments.reservationId, id)).orderBy(asc(folioPayments.paidAt));

  return c.json({
    reservation: {
      ...resRows[0],
      roomTotal: Number(resRows[0].roomTotal), chargesTotal: Number(resRows[0].chargesTotal),
      depositTotal: Number(resRows[0].depositTotal), paidTotal: Number(resRows[0].paidTotal),
      balanceDue: Number(resRows[0].balanceDue)
    },
    rooms: rrRows.map((r: any) => ({
      ...r, nightlyRate: Number(r.nightlyRate), nights: Number(r.nights), lineTotal: Number(r.lineTotal)
    })),
    folio: folioRows[0]
      ? {
          ...folioRows[0],
          totalCharges: Number(folioRows[0].totalCharges),
          totalPayments: Number(folioRows[0].totalPayments),
          balanceDue: Number(folioRows[0].balanceDue)
        }
      : null,
    charges: charges.map((ch: any) => ({
      ...ch, quantity: Number(ch.quantity), unitPrice: Number(ch.unitPrice), amount: Number(ch.amount)
    })),
    payments: payments.map((p: any) => ({ ...p, amount: Number(p.amount) }))
  });
});

accommodationRoutes.post('/reservations', requirePermission('rooms.reserve'), zValidator('json', reservationCreateSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const body = c.req.valid('json');
  try {
    const result = await db.transaction(async (tx) => {
      const g = await tx.select().from(guests)
        .where(and(eq(guests.id, body.guestId), eq(guests.hotelId, auth.hotelId))).limit(1);
      if (!g[0]) throw new BusinessError('Guest not found');

      const checkIn = new Date(body.checkInDate);
      const checkOut = new Date(body.checkOutDate);
      if (!(checkOut.getTime() > checkIn.getTime())) throw new BusinessError('Check-out must be after check-in');
      const nights = Math.max(1, Math.ceil((checkOut.getTime() - checkIn.getTime()) / 86400000));

      const roomIds = Array.from(new Set(body.rooms.map((r) => r.roomId)));
      const roomRows = await tx.select().from(rooms)
        .where(and(eq(rooms.hotelId, auth.hotelId), inArray(rooms.id, roomIds)));
      const roomMap = new Map<string, any>((roomRows as any[]).map((r: any) => [r.id, r]));
      if (roomMap.size !== roomIds.length) throw new BusinessError('One or more rooms not found');
      for (const id of roomIds) {
        const r = roomMap.get(id);
        if (!r.isActive || r.status === 'maintenance' || r.status === 'inactive') {
          throw new BusinessError(`Room ${r.roomNumber} is not available`);
        }
      }

      const conflicts = await tx.select({ roomId: reservationRooms.roomId, resNo: reservations.reservationNumber })
        .from(reservationRooms)
        .innerJoin(reservations, eq(reservationRooms.reservationId, reservations.id))
        .where(and(
          eq(reservations.hotelId, auth.hotelId),
          inArray(reservations.status, ['booked', 'checked_in']),
          inArray(reservationRooms.roomId, roomIds),
          lt(reservations.checkInDate, checkOut),
          gt(reservations.checkOutDate, checkIn)
        ));
      if ((conflicts as any[]).length > 0) {
        const c0: any = (conflicts as any[])[0];
        throw new BusinessError(`Room already reserved (${c0.resNo}) for those dates`);
      }

      const catRows = await tx.select().from(roomCategories).where(eq(roomCategories.hotelId, auth.hotelId));
      const catMap = new Map<string, any>((catRows as any[]).map((r: any) => [r.id, r]));

      let roomTotal = 0;
      const lines = body.rooms.map((rb) => {
        const room = roomMap.get(rb.roomId);
        const cat = catMap.get(room.categoryId);
        const rate = rb.nightlyRate !== undefined
          ? rb.nightlyRate
          : room.rateOverride != null ? Number(room.rateOverride) : Number(cat?.baseRate ?? 0);
        const lineTotal = rate * nights;
        roomTotal += lineTotal;
        return { roomId: rb.roomId, nightlyRate: rate, nights, lineTotal };
      });

      const reservationNumber = await nextDocumentNumber(tx, reservations, reservations.reservationNumber, auth.hotelId, 'RES');
      const ins = await tx.insert(reservations).values({
        hotelId: auth.hotelId, reservationNumber,
        guestId: body.guestId, status: 'booked',
        checkInDate: checkIn, checkOutDate: checkOut,
        adults: body.adults ?? 1, children: body.children ?? 0,
        notes: body.notes ?? null,
        roomTotal: roomTotal.toFixed(2), chargesTotal: '0.00',
        depositTotal: '0.00', paidTotal: '0.00', balanceDue: '0.00',
        createdByUserId: auth.userId
      }).returning();
      const res = ins[0]!;

      await tx.insert(reservationRooms).values(lines.map((l) => ({
        reservationId: res.id, roomId: l.roomId,
        nightlyRate: l.nightlyRate.toFixed(2), nights: l.nights, lineTotal: l.lineTotal.toFixed(2)
      })));

      await tx.insert(guestFolios).values({
        hotelId: auth.hotelId, reservationId: res.id, guestId: body.guestId, status: 'open'
      });

      return res;
    });

    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'rooms.reservation.create', entityType: 'reservation',
      entityId: result.id, after: { reservationNumber: result.reservationNumber, roomTotal: result.roomTotal }
    });
    return c.json({ data: result }, 201);
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

accommodationRoutes.post('/reservations/:id/check-in', requirePermission('rooms.checkin'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id');
  try {
    await db.transaction(async (tx) => {
      const resRows = await tx.select().from(reservations)
        .where(and(eq(reservations.id, id), eq(reservations.hotelId, auth.hotelId))).limit(1);
      const res = resRows[0];
      if (!res) throw new BusinessError('Reservation not found');
      if (res.status !== 'booked') throw new BusinessError('Only booked reservations can be checked in');

      const folioRows = await tx.select().from(guestFolios).where(eq(guestFolios.reservationId, id)).limit(1);
      const folio = folioRows[0];
      if (!folio) throw new BusinessError('Folio missing');

      const rrRows = await tx.select().from(reservationRooms).where(eq(reservationRooms.reservationId, id));
      const roomIds = (rrRows as any[]).map((r: any) => r.roomId);
      const roomRows = await tx.select().from(rooms)
        .where(and(eq(rooms.hotelId, auth.hotelId), inArray(rooms.id, roomIds)));
      const roomMap = new Map<string, any>((roomRows as any[]).map((r: any) => [r.id, r]));

      let added = 0;
      for (const rr of rrRows as any[]) {
        const room = roomMap.get(rr.roomId);
        if (!room) throw new BusinessError('Room missing');
        await tx.update(rooms).set({ status: 'occupied', updatedAt: new Date() }).where(eq(rooms.id, room.id));
        await tx.insert(checkIns).values({
          hotelId: auth.hotelId, reservationId: id, roomId: room.id, checkedInByUserId: auth.userId
        });
        const amount = Number(rr.lineTotal);
        await tx.insert(guestCharges).values({
          hotelId: auth.hotelId, folioId: folio.id, reservationId: id,
          chargeType: 'room_night',
          description: `Room ${room.roomNumber} — ${rr.nights} night(s)`,
          quantity: String(rr.nights), unitPrice: Number(rr.nightlyRate).toFixed(2),
          amount: amount.toFixed(2), postedByUserId: auth.userId
        });
        added += amount;
      }

      const newCharges = Number(folio.totalCharges) + added;
      const newBalance = newCharges - Number(folio.totalPayments);
      await tx.update(guestFolios).set({
        totalCharges: newCharges.toFixed(2), balanceDue: newBalance.toFixed(2), updatedAt: new Date()
      }).where(eq(guestFolios.id, folio.id));
      await tx.update(reservations).set({
        status: 'checked_in', chargesTotal: newCharges.toFixed(2),
        balanceDue: newBalance.toFixed(2), updatedAt: new Date()
      }).where(eq(reservations.id, id));
    });

    await writeAudit(c, { hotelId: auth.hotelId, userId: auth.userId, action: 'rooms.checkin', entityType: 'reservation', entityId: id });
    return c.json({ ok: true });
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

const chargeSchema = z.object({
  chargeType: z.enum(['restaurant', 'bar', 'other', 'room_night']),
  description: z.string().trim().min(1).max(200),
  quantity: z.number().positive().optional(),
  unitPrice: z.number().nonnegative()
});
accommodationRoutes.post('/reservations/:id/charges', requirePermission('rooms.folio.charge'), zValidator('json', chargeSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id'); const body = c.req.valid('json');
  try {
    const result = await db.transaction(async (tx) => {
      const resRows = await tx.select().from(reservations)
        .where(and(eq(reservations.id, id), eq(reservations.hotelId, auth.hotelId))).limit(1);
      const res = resRows[0];
      if (!res) throw new BusinessError('Reservation not found');
      if (res.status === 'cancelled') throw new BusinessError('Reservation cancelled');
      const folioRows = await tx.select().from(guestFolios).where(eq(guestFolios.reservationId, id)).limit(1);
      const folio = folioRows[0];
      if (!folio) throw new BusinessError('Folio missing');
      if (folio.status !== 'open') throw new BusinessError('Folio is closed');

      const qty = body.quantity ?? 1;
      const amount = qty * body.unitPrice;
      const ins = await tx.insert(guestCharges).values({
        hotelId: auth.hotelId, folioId: folio.id, reservationId: id,
        chargeType: body.chargeType, description: body.description,
        quantity: qty.toFixed(3), unitPrice: body.unitPrice.toFixed(2),
        amount: amount.toFixed(2), postedByUserId: auth.userId
      }).returning();

      const newCharges = Number(folio.totalCharges) + amount;
      const newBalance = newCharges - Number(folio.totalPayments);
      await tx.update(guestFolios).set({
        totalCharges: newCharges.toFixed(2), balanceDue: newBalance.toFixed(2), updatedAt: new Date()
      }).where(eq(guestFolios.id, folio.id));
      await tx.update(reservations).set({
        chargesTotal: newCharges.toFixed(2), balanceDue: newBalance.toFixed(2), updatedAt: new Date()
      }).where(eq(reservations.id, id));
      return ins[0]!;
    });
    return c.json({ data: result }, 201);
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

const paymentSchema = z.object({
  method: z.enum(['cash', 'mtn', 'airtel', 'bank']),
  amount: z.number().positive(),
  isDeposit: z.boolean().optional(),
  reference: z.string().trim().max(120).nullable().optional()
});
accommodationRoutes.post('/reservations/:id/payments', requirePermission('rooms.folio.charge'), zValidator('json', paymentSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id'); const body = c.req.valid('json');
  try {
    const result = await db.transaction(async (tx) => {
      const resRows = await tx.select().from(reservations)
        .where(and(eq(reservations.id, id), eq(reservations.hotelId, auth.hotelId))).limit(1);
      const res = resRows[0];
      if (!res) throw new BusinessError('Reservation not found');
      if (res.status === 'cancelled') throw new BusinessError('Reservation cancelled');

      const folioRows = await tx.select().from(guestFolios).where(eq(guestFolios.reservationId, id)).limit(1);
      const folio = folioRows[0];
      if (!folio) throw new BusinessError('Folio missing');
      const isOpen = folio.status === 'open';
      const currentBalance = Number(folio.balanceDue);
      if (!isOpen && body.amount > currentBalance + 0.009) {
        throw new BusinessError(`Amount exceeds balance due (${currentBalance})`);
      }

      const ins = await tx.insert(folioPayments).values({
        hotelId: auth.hotelId, folioId: folio.id, reservationId: id,
        method: body.method, amount: body.amount.toFixed(2),
        isDeposit: body.isDeposit ?? isOpen,
        reference: body.reference ?? null, receivedByUserId: auth.userId
      }).returning();
      const payment = ins[0]!;

      const newPaid = Number(folio.totalPayments) + body.amount;
      const newBalance = Number(folio.totalCharges) - newPaid;
      await tx.update(guestFolios).set({
        totalPayments: newPaid.toFixed(2), balanceDue: newBalance.toFixed(2), updatedAt: new Date()
      }).where(eq(guestFolios.id, folio.id));
      await tx.update(reservations).set({
        paidTotal: newPaid.toFixed(2),
        depositTotal: isOpen ? (Number(res.depositTotal) + body.amount).toFixed(2) : res.depositTotal,
        balanceDue: newBalance.toFixed(2), updatedAt: new Date()
      }).where(eq(reservations.id, id));

      const payAcct = body.method === 'cash' ? '1000' : body.method === 'mtn' ? '1010' : body.method === 'airtel' ? '1020' : '1030';
      await postJournalEntry(tx, {
        hotelId: auth.hotelId,
        description: `Reservation ${res.reservationNumber} payment (${body.method})`,
        referenceType: 'folio_payment',
        referenceId: payment.id,
        postedByUserId: auth.userId,
        lines: [
          { accountCode: payAcct, debit: body.amount, memo: `Reservation ${res.reservationNumber}` },
          { accountCode: isOpen ? '2100' : '1100', credit: body.amount, memo: `Reservation ${res.reservationNumber}` }
        ]
      });

      if (body.method === 'cash') {
        const openTill = (await tx.select().from(tillSessions)
          .where(and(
            eq(tillSessions.hotelId, auth.hotelId),
            eq(tillSessions.cashierUserId, auth.userId),
            eq(tillSessions.status, 'open')
          )).limit(1))[0];
        if (openTill) {
          await tx.insert(tillTransactions).values({
            hotelId: auth.hotelId, tillSessionId: openTill.id,
            transactionType: 'cash_sale', amount: body.amount.toFixed(2), direction: 'in',
            referenceType: 'folio_payment', referenceId: payment.id,
            description: `Reservation ${res.reservationNumber} cash payment`,
            performedByUserId: auth.userId
          });
        } else {
          const handoverNumber = await nextDocumentNumber(tx, cashHandovers, cashHandovers.handoverNumber, auth.hotelId, 'HND');
          await tx.insert(cashHandovers).values({
            hotelId: auth.hotelId, handoverNumber, fromUserId: auth.userId,
            amount: body.amount.toFixed(2), status: 'pending',
            notes: `Cash collected for reservation ${res.reservationNumber}`
          });
        }
      }

      return payment;
    });

    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'rooms.folio.payment', entityType: 'folio_payment',
      entityId: result.id, after: { reservationId: id, amount: body.amount, method: body.method }
    });
    return c.json({ data: result }, 201);
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

accommodationRoutes.post('/reservations/:id/check-out', requirePermission('rooms.checkout'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id');
  try {
    const result = await db.transaction(async (tx) => {
      const resRows = await tx.select().from(reservations)
        .where(and(eq(reservations.id, id), eq(reservations.hotelId, auth.hotelId))).limit(1);
      const res = resRows[0];
      if (!res) throw new BusinessError('Reservation not found');
      if (res.status !== 'checked_in') throw new BusinessError('Only checked-in reservations can be checked out');

      const folioRows = await tx.select().from(guestFolios).where(eq(guestFolios.reservationId, id)).limit(1);
      const folio = folioRows[0];
      if (!folio) throw new BusinessError('Folio missing');
      if (folio.status !== 'open') throw new BusinessError('Folio already closed');

      const charges = await tx.select().from(guestCharges).where(eq(guestCharges.reservationId, id));
      const unrecognizedByType: Record<string, number> = { room_night: 0, restaurant: 0, bar: 0, other: 0 };
      let posOriginatedTotal = 0;
      for (const ch of charges as any[]) {
        if (ch.orderId) {
          posOriginatedTotal += Number(ch.amount);
        } else {
          const t = ch.chargeType as string;
          unrecognizedByType[t] = (unrecognizedByType[t] ?? 0) + Number(ch.amount);
        }
      }
      const unrecognizedTotal = Object.values(unrecognizedByType).reduce((s, v) => s + v, 0);
      const totalCharges = unrecognizedTotal + posOriginatedTotal;
      const paid = Number(folio.totalPayments);
      const applied = Math.min(paid, totalCharges);
      const balance = Math.round((totalCharges - applied) * 100) / 100;

      if (totalCharges > 0.009) {
        const revMap: Record<string, string> = { room_night: '4000', restaurant: '4010', bar: '4020', other: '4040' };
        const lines: any[] = [];
        if (applied > 0.009) lines.push({ accountCode: '2100', debit: applied, memo: `Deposits applied ${res.reservationNumber}` });
        if (unrecognizedTotal > applied + 0.009) {
          lines.push({ accountCode: '1100', debit: unrecognizedTotal - applied, memo: `Balance due (new charges) ${res.reservationNumber}` });
        }
        if (applied > unrecognizedTotal + 0.009) {
          lines.push({ accountCode: '1100', credit: applied - unrecognizedTotal, memo: `Deposits applied to prior charges ${res.reservationNumber}` });
        }
        for (const [t, amt] of Object.entries(unrecognizedByType)) {
          if (amt > 0.009) lines.push({ accountCode: revMap[t] ?? '4040', credit: amt, memo: `${t} ${res.reservationNumber}` });
        }
        await postJournalEntry(tx, {
          hotelId: auth.hotelId,
          description: `Check-out ${res.reservationNumber} (stay ${totalCharges}, deposit ${applied}, balance ${balance})`,
          referenceType: 'reservation_checkout',
          referenceId: res.id,
          postedByUserId: auth.userId,
          lines
        });
      }

      await tx.insert(checkOuts).values({
        hotelId: auth.hotelId, reservationId: id, folioId: folio.id,
        checkedOutByUserId: auth.userId,
        totalCharges: totalCharges.toFixed(2),
        depositsApplied: applied.toFixed(2),
        balanceDue: balance.toFixed(2)
      });

      await tx.update(guestFolios).set({
        status: 'closed', closedAt: new Date(),
        balanceDue: balance.toFixed(2), updatedAt: new Date()
      }).where(eq(guestFolios.id, folio.id));

      await tx.update(reservations).set({
        status: 'checked_out',
        balanceDue: balance.toFixed(2), updatedAt: new Date()
      }).where(eq(reservations.id, id));

      const rrRows = await tx.select().from(reservationRooms).where(eq(reservationRooms.reservationId, id));
      const roomIds = (rrRows as any[]).map((r: any) => r.roomId);
      if (roomIds.length) {
        await tx.update(rooms).set({ status: 'cleaning', updatedAt: new Date() })
          .where(and(eq(rooms.hotelId, auth.hotelId), inArray(rooms.id, roomIds)));
      }

      return { totalCharges, applied, balance };
    });

    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'rooms.checkout', entityType: 'reservation', entityId: id, after: result
    });
    return c.json({ ok: true, data: result });
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

accommodationRoutes.post('/reservations/:id/cancel', requirePermission('rooms.reserve'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id');
  const body = await c.req.json().catch(() => ({} as any));
  const reason = typeof body?.reason === 'string' ? body.reason.trim() || null : null;
  const rows = await db.select().from(reservations)
    .where(and(eq(reservations.id, id), eq(reservations.hotelId, auth.hotelId))).limit(1);
  if (!rows[0]) return c.json({ error: 'Reservation not found' }, 404);
  if (rows[0].status !== 'booked') return c.json({ error: 'Only booked reservations can be cancelled' }, 409);
  await db.update(reservations).set({
    status: 'cancelled', cancelledAt: new Date(), cancelReason: reason, updatedAt: new Date()
  }).where(eq(reservations.id, id));
  await writeAudit(c, {
    hotelId: auth.hotelId, userId: auth.userId,
    action: 'rooms.reservation.cancel', entityType: 'reservation', entityId: id, after: { reason }
  });
  return c.json({ ok: true });
});

// ---------- Room extension ----------
const extendSchema = z.object({ nights: z.number().int().positive().max(365) });

accommodationRoutes.post('/reservations/:id/extend', requirePermission('rooms.checkin'), zValidator('json', extendSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id'); const body = c.req.valid('json');
  try {
    const result = await db.transaction(async (tx) => {
      const res = (await tx.select().from(reservations)
        .where(and(eq(reservations.id, id), eq(reservations.hotelId, auth.hotelId))).limit(1))[0];
      if (!res) throw new BusinessError('Reservation not found');
      if (res.status !== 'checked_in') throw new BusinessError('Only checked-in reservations can be extended');

      const folio = (await tx.select().from(guestFolios)
        .where(eq(guestFolios.reservationId, id)).limit(1))[0];
      if (!folio || folio.status !== 'open') throw new BusinessError('Guest folio is not open');

      const rrRows = await tx.select().from(reservationRooms).where(eq(reservationRooms.reservationId, id));
      if (!rrRows.length) throw new BusinessError('No rooms on this reservation');

      const roomIds = (rrRows as any[]).map((r: any) => r.roomId);
      const roomRows = await tx.select().from(rooms).where(and(eq(rooms.hotelId, auth.hotelId), inArray(rooms.id, roomIds)));
      const roomMap = new Map<string, any>((roomRows as any[]).map((r: any) => [r.id, r]));

      let added = 0;
      for (const rr of rrRows as any[]) {
        const room = roomMap.get(rr.roomId);
        if (!room) throw new BusinessError('Room missing');
        const oldNights = Number(rr.nights);
        const rate = Number(rr.nightlyRate);
        const newNights = oldNights + body.nights;
        const newLineTotal = newNights * rate;
        const extraAmount = body.nights * rate;

        await tx.update(reservationRooms).set({
          nights: newNights,
          lineTotal: newLineTotal.toFixed(2)
        }).where(eq(reservationRooms.id, rr.id));

        await tx.insert(guestCharges).values({
          hotelId: auth.hotelId, folioId: folio.id, reservationId: id,
          chargeType: 'room_night',
          description: `Room ${room.roomNumber} — ${body.nights} extra night(s) (extension)`,
          quantity: String(body.nights), unitPrice: rate.toFixed(2),
          amount: extraAmount.toFixed(2), postedByUserId: auth.userId
        });
        added += extraAmount;
      }

      const newCheckOut = new Date(res.checkOutDate);
      newCheckOut.setUTCDate(newCheckOut.getUTCDate() + body.nights);

      const newCharges = Number(folio.totalCharges) + added;
      const newBalance = newCharges - Number(folio.totalPayments);
      const newRoomTotal = Number(res.roomTotal) + added;

      await tx.update(guestFolios).set({
        totalCharges: newCharges.toFixed(2), balanceDue: newBalance.toFixed(2), updatedAt: new Date()
      }).where(eq(guestFolios.id, folio.id));
      await tx.update(reservations).set({
        checkOutDate: newCheckOut,
        roomTotal: newRoomTotal.toFixed(2),
        chargesTotal: newCharges.toFixed(2),
        balanceDue: newBalance.toFixed(2),
        updatedAt: new Date()
      }).where(eq(reservations.id, id));

      return { added, newCheckOut };
    });

    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'rooms.reservation.extend', entityType: 'reservation', entityId: id,
      after: { nights: body.nights, added: result.added }
    });
    return c.json({ ok: true, data: result });
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

// ---------- Room change ----------
const changeRoomSchema = z.object({
  fromRoomId: z.string().uuid(),
  toRoomId: z.string().uuid(),
  nightlyRate: z.number().nonnegative().optional()
});

accommodationRoutes.post('/reservations/:id/change-room', requirePermission('rooms.checkin'), zValidator('json', changeRoomSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id'); const body = c.req.valid('json');
  if (body.fromRoomId === body.toRoomId) return c.json({ error: 'Source and destination rooms must differ' }, 400);
  try {
    const result = await db.transaction(async (tx) => {
      const res = (await tx.select().from(reservations)
        .where(and(eq(reservations.id, id), eq(reservations.hotelId, auth.hotelId))).limit(1))[0];
      if (!res) throw new BusinessError('Reservation not found');
      if (res.status !== 'checked_in') throw new BusinessError('Only checked-in reservations can change rooms');

      const folio = (await tx.select().from(guestFolios)
        .where(eq(guestFolios.reservationId, id)).limit(1))[0];
      if (!folio || folio.status !== 'open') throw new BusinessError('Guest folio is not open');

      const rrRows = await tx.select().from(reservationRooms).where(eq(reservationRooms.reservationId, id));
      const existingRR = (rrRows as any[]).find((r: any) => r.roomId === body.fromRoomId);
      if (!existingRR) throw new BusinessError('Guest is not currently assigned to that room');
      if ((rrRows as any[]).some((r: any) => r.roomId === body.toRoomId)) throw new BusinessError('Destination room is already assigned to this reservation');

      const toRoom = (await tx.select().from(rooms)
        .where(and(eq(rooms.id, body.toRoomId), eq(rooms.hotelId, auth.hotelId))).limit(1))[0];
      if (!toRoom) throw new BusinessError('Destination room not found');
      if (!toRoom.isActive) throw new BusinessError('Destination room is inactive');
      if (toRoom.status === 'occupied' || toRoom.status === 'maintenance' || toRoom.status === 'inactive') {
        throw new BusinessError(`Destination room ${toRoom.roomNumber} is not available (${toRoom.status})`);
      }
      const fromRoom = (await tx.select().from(rooms)
        .where(and(eq(rooms.id, body.fromRoomId), eq(rooms.hotelId, auth.hotelId))).limit(1))[0];
      if (!fromRoom) throw new BusinessError('Source room not found');

      const toCategory = (await tx.select().from(roomCategories).where(eq(roomCategories.id, toRoom.categoryId)).limit(1))[0];
      const oldRate = Number(existingRR.nightlyRate);
      const newRate = body.nightlyRate !== undefined
        ? body.nightlyRate
        : toRoom.rateOverride != null
          ? Number(toRoom.rateOverride)
          : Number(toCategory?.baseRate ?? oldRate);
      const nights = Number(existingRR.nights);
      const deltaAmount = (newRate - oldRate) * nights;

      await tx.delete(reservationRooms).where(eq(reservationRooms.id, existingRR.id));
      await tx.insert(reservationRooms).values({
        reservationId: id, roomId: body.toRoomId,
        nightlyRate: newRate.toFixed(2), nights, lineTotal: (newRate * nights).toFixed(2)
      });

      await tx.update(rooms).set({ status: 'cleaning', updatedAt: new Date() }).where(eq(rooms.id, body.fromRoomId));
      await tx.update(rooms).set({ status: 'occupied', updatedAt: new Date() }).where(eq(rooms.id, body.toRoomId));

      await tx.insert(checkIns).values({
        hotelId: auth.hotelId, reservationId: id, roomId: body.toRoomId,
        checkedInByUserId: auth.userId,
        notes: `Room change from ${fromRoom.roomNumber} to ${toRoom.roomNumber}`
      });

      if (Math.abs(deltaAmount) > 0.009) {
        await tx.insert(guestCharges).values({
          hotelId: auth.hotelId, folioId: folio.id, reservationId: id,
          chargeType: 'room_night',
          description: `Room change ${fromRoom.roomNumber} → ${toRoom.roomNumber} rate adjustment`,
          quantity: String(nights), unitPrice: (newRate - oldRate).toFixed(2),
          amount: deltaAmount.toFixed(2), postedByUserId: auth.userId
        });
      }

      const newRoomTotal = Math.round((Number(res.roomTotal) + deltaAmount) * 100) / 100;
      const newCharges = Math.round((Number(folio.totalCharges) + deltaAmount) * 100) / 100;
      const newBalance = Math.round((newCharges - Number(folio.totalPayments)) * 100) / 100;

      await tx.update(guestFolios).set({
        totalCharges: newCharges.toFixed(2), balanceDue: newBalance.toFixed(2), updatedAt: new Date()
      }).where(eq(guestFolios.id, folio.id));
      await tx.update(reservations).set({
        roomTotal: newRoomTotal.toFixed(2),
        chargesTotal: newCharges.toFixed(2),
        balanceDue: newBalance.toFixed(2),
        updatedAt: new Date()
      }).where(eq(reservations.id, id));

      return { fromRoomNumber: fromRoom.roomNumber, toRoomNumber: toRoom.roomNumber, deltaAmount };
    });

    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'rooms.reservation.change_room', entityType: 'reservation', entityId: id, after: result
    });
    return c.json({ ok: true, data: result });
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

// ---------- Room calendar ----------
accommodationRoutes.get('/calendar', requirePermission('rooms.view'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db');
  const fromParam = c.req.query('from');
  const toParam = c.req.query('to');
  const from = fromParam ? new Date(fromParam) : new Date(new Date().setUTCHours(0, 0, 0, 0));
  const to = toParam ? new Date(toParam) : new Date(from.getTime() + 14 * 86400000);

  const roomRows = await db.select({
    id: rooms.id, roomNumber: rooms.roomNumber, status: rooms.status,
    categoryName: roomCategories.name, isActive: rooms.isActive
  }).from(rooms)
    .leftJoin(roomCategories, eq(rooms.categoryId, roomCategories.id))
    .where(and(eq(rooms.hotelId, auth.hotelId), eq(rooms.isActive, true)))
    .orderBy(asc(rooms.roomNumber));

  const bookingRows = await db.select({
    id: reservations.id,
    reservationNumber: reservations.reservationNumber,
    guestName: sql<string>`${guests.firstName} || ' ' || ${guests.lastName}`,
    status: reservations.status,
    checkInDate: reservations.checkInDate,
    checkOutDate: reservations.checkOutDate,
    roomId: reservationRooms.roomId,
    roomNumber: rooms.roomNumber
  }).from(reservationRooms)
    .innerJoin(reservations, eq(reservationRooms.reservationId, reservations.id))
    .innerJoin(guests, eq(reservations.guestId, guests.id))
    .innerJoin(rooms, eq(reservationRooms.roomId, rooms.id))
    .where(and(
      eq(reservations.hotelId, auth.hotelId),
      inArray(reservations.status, ['booked', 'checked_in']),
      lt(reservations.checkInDate, to),
      gt(reservations.checkOutDate, from)
    ))
    .orderBy(asc(reservations.checkInDate));

  return c.json({ data: { rooms: roomRows, bookings: bookingRows, from: from.toISOString(), to: to.toISOString() } });
});