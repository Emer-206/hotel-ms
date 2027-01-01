import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, asc, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import {
  eventBookings, eventExpenses, eventPayments, eventServices, tillSessions, tillTransactions, venues
} from '@hms/db';
import { postJournalEntry } from '@hms/accounting';
import type { AppEnv } from '../types';
import { requireAuth, requirePermission } from '../middleware/auth';
import { writeAudit } from '../lib/audit';
import { BusinessError, nextDocumentNumber } from '../lib/stock';

export const eventsRoutes = new Hono<AppEnv>();
eventsRoutes.use('*', requireAuth);

const venueSchema = z.object({
  code: z.string().trim().min(1).max(30).transform((s) => s.toUpperCase()),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).nullable().optional(),
  capacity: z.number().int().positive().max(100000).nullable().optional(),
  baseRate: z.number().nonnegative().nullable().optional()
});
const venueUpdateSchema = venueSchema.partial().extend({ isActive: z.boolean().optional() });

eventsRoutes.get('/venues', requirePermission('events.view'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db');
  const rows = await db.select().from(venues).where(eq(venues.hotelId, auth.hotelId)).orderBy(asc(venues.name));
  return c.json({ data: rows.map((v: any) => ({ ...v, baseRate: v.baseRate != null ? Number(v.baseRate) : null })) });
});
eventsRoutes.post('/venues', requirePermission('events.manage'), zValidator('json', venueSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const body = c.req.valid('json');
  const dup = await db.select({ id: venues.id }).from(venues)
    .where(and(eq(venues.hotelId, auth.hotelId), eq(venues.code, body.code))).limit(1);
  if (dup[0]) return c.json({ error: 'Venue code exists' }, 409);
  const ins = await db.insert(venues).values({
    hotelId: auth.hotelId, code: body.code, name: body.name,
    description: body.description ?? null, capacity: body.capacity ?? null,
    baseRate: body.baseRate != null ? body.baseRate.toFixed(2) : null
  }).returning();
  return c.json({ data: ins[0] }, 201);
});
eventsRoutes.patch('/venues/:id', requirePermission('events.manage'), zValidator('json', venueUpdateSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id'); const body = c.req.valid('json');
  const before = await db.select().from(venues).where(and(eq(venues.id, id), eq(venues.hotelId, auth.hotelId))).limit(1);
  if (!before[0]) return c.json({ error: 'Venue not found' }, 404);
  const patch: Record<string, unknown> = {};
  for (const k of ['name', 'description', 'capacity', 'isActive'] as const) {
    if (body[k] !== undefined) patch[k] = body[k];
  }
  if (body.baseRate !== undefined) patch.baseRate = body.baseRate != null ? body.baseRate.toFixed(2) : null;
  if (Object.keys(patch).length) await db.update(venues).set(patch as any).where(eq(venues.id, id));
  return c.json({ ok: true });
});

const bookingCreateSchema = z.object({
  venueId: z.string().uuid().nullable().optional(),
  guestName: z.string().trim().min(1).max(150),
  guestPhone: z.string().trim().max(40).nullable().optional(),
  guestEmail: z.string().trim().email().nullable().optional(),
  eventType: z.enum(['wedding', 'conference', 'birthday', 'corporate', 'other']).default('other'),
  eventDate: z.string().datetime(),
  startTime: z.string().trim().max(10).nullable().optional(),
  endTime: z.string().trim().max(10).nullable().optional(),
  expectedGuests: z.number().int().positive().nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional()
});

async function getBookingTotals(tx: any, hotelId: string, bookingId: string) {
  const svcRows = await tx.select({ total: sql<string>`coalesce(sum(${eventServices.amount}), 0)` })
    .from(eventServices).where(eq(eventServices.bookingId, bookingId));
  const payRows = await tx.select({ total: sql<string>`coalesce(sum(${eventPayments.amount}), 0)` })
    .from(eventPayments).where(eq(eventPayments.bookingId, bookingId));
  const expRows = await tx.select({ total: sql<string>`coalesce(sum(${eventExpenses.amount}), 0)` })
    .from(eventExpenses).where(eq(eventExpenses.bookingId, bookingId));
  const quoted = Number(svcRows[0]?.total ?? 0);
  const paid = Number(payRows[0]?.total ?? 0);
  const expenses = Number(expRows[0]?.total ?? 0);
  const balance = Math.max(0, quoted - paid);
  await tx.update(eventBookings).set({
    quotedAmount: quoted.toFixed(2), paidTotal: paid.toFixed(2),
    balanceDue: balance.toFixed(2), expensesTotal: expenses.toFixed(2),
    updatedAt: new Date()
  }).where(and(eq(eventBookings.id, bookingId), eq(eventBookings.hotelId, hotelId)));
  return { quoted, paid, expenses, balance };
}

eventsRoutes.get('/bookings', requirePermission('events.view'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db');
  const status = c.req.query('status');
  const conditions = [eq(eventBookings.hotelId, auth.hotelId)];
  if (status) conditions.push(eq(eventBookings.status, status));
  const rows = await db.select({
    id: eventBookings.id, bookingNumber: eventBookings.bookingNumber,
    venueId: eventBookings.venueId, venueName: venues.name,
    guestName: eventBookings.guestName, guestPhone: eventBookings.guestPhone,
    eventType: eventBookings.eventType, eventDate: eventBookings.eventDate,
    expectedGuests: eventBookings.expectedGuests, status: eventBookings.status,
    quotedAmount: eventBookings.quotedAmount, paidTotal: eventBookings.paidTotal,
    balanceDue: eventBookings.balanceDue, expensesTotal: eventBookings.expensesTotal,
    createdAt: eventBookings.createdAt, completedAt: eventBookings.completedAt
  }).from(eventBookings)
    .leftJoin(venues, eq(eventBookings.venueId, venues.id))
    .where(and(...conditions))
    .orderBy(desc(eventBookings.eventDate)).limit(200);
  return c.json({
    data: (rows as any[]).map((r: any) => ({
      ...r,
      quotedAmount: Number(r.quotedAmount), paidTotal: Number(r.paidTotal),
      balanceDue: Number(r.balanceDue), expensesTotal: Number(r.expensesTotal)
    }))
  });
});

eventsRoutes.get('/bookings/:id', requirePermission('events.view'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id');
  const bRows = await db.select({
    id: eventBookings.id, bookingNumber: eventBookings.bookingNumber,
    venueId: eventBookings.venueId, venueName: venues.name,
    guestName: eventBookings.guestName, guestPhone: eventBookings.guestPhone, guestEmail: eventBookings.guestEmail,
    eventType: eventBookings.eventType, eventDate: eventBookings.eventDate,
    startTime: eventBookings.startTime, endTime: eventBookings.endTime,
    expectedGuests: eventBookings.expectedGuests, status: eventBookings.status,
    quotedAmount: eventBookings.quotedAmount, paidTotal: eventBookings.paidTotal,
    balanceDue: eventBookings.balanceDue, expensesTotal: eventBookings.expensesTotal,
    notes: eventBookings.notes, completedAt: eventBookings.completedAt,
    cancelledAt: eventBookings.cancelledAt, cancelReason: eventBookings.cancelReason,
    createdAt: eventBookings.createdAt
  }).from(eventBookings)
    .leftJoin(venues, eq(eventBookings.venueId, venues.id))
    .where(and(eq(eventBookings.id, id), eq(eventBookings.hotelId, auth.hotelId))).limit(1);
  if (!bRows[0]) return c.json({ error: 'Booking not found' }, 404);

  const svcRows = await db.select().from(eventServices).where(eq(eventServices.bookingId, id)).orderBy(asc(eventServices.createdAt));
  const payRows = await db.select().from(eventPayments).where(eq(eventPayments.bookingId, id)).orderBy(asc(eventPayments.paidAt));
  const expRows = await db.select().from(eventExpenses).where(eq(eventExpenses.bookingId, id)).orderBy(asc(eventExpenses.incurredAt));

  return c.json({
    booking: {
      ...bRows[0] as any,
      quotedAmount: Number((bRows[0] as any).quotedAmount),
      paidTotal: Number((bRows[0] as any).paidTotal),
      balanceDue: Number((bRows[0] as any).balanceDue),
      expensesTotal: Number((bRows[0] as any).expensesTotal)
    },
    services: (svcRows as any[]).map((s: any) => ({
      ...s, quantity: Number(s.quantity), unitPrice: Number(s.unitPrice), amount: Number(s.amount)
    })),
    payments: (payRows as any[]).map((p: any) => ({ ...p, amount: Number(p.amount) })),
    expenses: (expRows as any[]).map((e: any) => ({ ...e, amount: Number(e.amount) }))
  });
});

eventsRoutes.post('/bookings', requirePermission('events.manage'), zValidator('json', bookingCreateSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const body = c.req.valid('json');
  try {
    const result = await db.transaction(async (tx) => {
      if (body.venueId) {
        const v = await tx.select().from(venues)
          .where(and(eq(venues.id, body.venueId), eq(venues.hotelId, auth.hotelId))).limit(1);
        if (!v[0]) throw new BusinessError('Venue not found');

        const eventDate = new Date(body.eventDate);
        const dayStart = new Date(eventDate); dayStart.setUTCHours(0, 0, 0, 0);
        const dayEnd = new Date(dayStart); dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);

        const conflict = await tx.select({
          bookingNumber: eventBookings.bookingNumber
        }).from(eventBookings)
          .where(and(
            eq(eventBookings.hotelId, auth.hotelId),
            eq(eventBookings.venueId, body.venueId),
            inArray(eventBookings.status, ['booked', 'completed']),
            gte(eventBookings.eventDate, dayStart),
            lt(eventBookings.eventDate, dayEnd)
          )).limit(1);
        if ((conflict as any[])[0]) {
          throw new BusinessError(`Venue already booked on that date (${(conflict as any[])[0].bookingNumber})`);
        }
      }
      const bookingNumber = await nextDocumentNumber(tx, eventBookings, eventBookings.bookingNumber, auth.hotelId, 'EVT');
      const ins = await tx.insert(eventBookings).values({
        hotelId: auth.hotelId, bookingNumber,
        venueId: body.venueId ?? null,
        guestName: body.guestName, guestPhone: body.guestPhone ?? null, guestEmail: body.guestEmail ?? null,
        eventType: body.eventType, eventDate: new Date(body.eventDate),
        startTime: body.startTime ?? null, endTime: body.endTime ?? null,
        expectedGuests: body.expectedGuests ?? null, notes: body.notes ?? null,
        createdByUserId: auth.userId
      }).returning();
      return ins[0]!;
    });
    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'events.booking.create', entityType: 'event_booking',
      entityId: result.id, after: { bookingNumber: result.bookingNumber, guestName: body.guestName }
    });
    return c.json({ data: result }, 201);
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

const serviceSchema = z.object({
  description: z.string().trim().min(1).max(200),
  quantity: z.number().positive().optional(),
  unitPrice: z.number().nonnegative(),
  notes: z.string().trim().max(300).nullable().optional()
});
eventsRoutes.post('/bookings/:id/services', requirePermission('events.manage'), zValidator('json', serviceSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id'); const body = c.req.valid('json');
  try {
    const result = await db.transaction(async (tx) => {
      const b = (await tx.select().from(eventBookings)
        .where(and(eq(eventBookings.id, id), eq(eventBookings.hotelId, auth.hotelId))).limit(1))[0];
      if (!b) throw new BusinessError('Booking not found');
      if (b.status !== 'booked') throw new BusinessError('Only booked events can be edited');
      const qty = body.quantity ?? 1;
      const amount = qty * body.unitPrice;
      const ins = await tx.insert(eventServices).values({
        bookingId: id, description: body.description,
        quantity: qty.toFixed(3), unitPrice: body.unitPrice.toFixed(2),
        amount: amount.toFixed(2), notes: body.notes ?? null
      }).returning();
      await getBookingTotals(tx, auth.hotelId, id);
      return ins[0]!;
    });
    return c.json({ data: result }, 201);
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

eventsRoutes.delete('/bookings/:id/services/:serviceId', requirePermission('events.manage'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id'); const serviceId = c.req.param('serviceId');
  try {
    await db.transaction(async (tx) => {
      const b = (await tx.select().from(eventBookings)
        .where(and(eq(eventBookings.id, id), eq(eventBookings.hotelId, auth.hotelId))).limit(1))[0];
      if (!b) throw new BusinessError('Booking not found');
      if (b.status !== 'booked') throw new BusinessError('Only booked events can be edited');
      await tx.delete(eventServices).where(and(eq(eventServices.id, serviceId), eq(eventServices.bookingId, id)));
      await getBookingTotals(tx, auth.hotelId, id);
    });
    return c.json({ ok: true });
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

const paymentSchema = z.object({
  method: z.enum(['cash', 'mtn', 'airtel', 'bank']),
  amount: z.number().positive(),
  reference: z.string().trim().max(120).nullable().optional()
});
eventsRoutes.post('/bookings/:id/payments', requirePermission('events.manage'), zValidator('json', paymentSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id'); const body = c.req.valid('json');
  try {
    const result = await db.transaction(async (tx) => {
      const b = (await tx.select().from(eventBookings)
        .where(and(eq(eventBookings.id, id), eq(eventBookings.hotelId, auth.hotelId))).limit(1))[0];
      if (!b) throw new BusinessError('Booking not found');
      if (b.status === 'cancelled') throw new BusinessError('Booking cancelled');
      const totals = await getBookingTotals(tx, auth.hotelId, id);
      const isDeposit = b.status === 'booked';
      if (!isDeposit && body.amount > totals.balance + 0.009) {
        throw new BusinessError(`Amount exceeds balance due (${totals.balance})`);
      }
      const ins = await tx.insert(eventPayments).values({
        hotelId: auth.hotelId, bookingId: id,
        method: body.method, amount: body.amount.toFixed(2),
        isDeposit, reference: body.reference ?? null, receivedByUserId: auth.userId
      }).returning();
      const payment = ins[0]!;

      const payAcct = body.method === 'cash' ? '1000' : body.method === 'mtn' ? '1010' : body.method === 'airtel' ? '1020' : '1030';
      const crAcct = isDeposit ? '2100' : '1100';
      await postJournalEntry(tx, {
        hotelId: auth.hotelId,
        description: `Event ${b.bookingNumber} payment (${body.method}, ${isDeposit ? 'deposit' : 'settlement'})`,
        referenceType: 'event_payment', referenceId: payment.id,
        postedByUserId: auth.userId,
        lines: [
          { accountCode: payAcct, debit: body.amount, memo: `Event ${b.bookingNumber}` },
          { accountCode: crAcct, credit: body.amount, memo: `Event ${b.bookingNumber}` }
        ]
      });

      if (body.method === 'cash') {
        const openTill = (await tx.select().from(tillSessions)
          .where(and(eq(tillSessions.hotelId, auth.hotelId), eq(tillSessions.cashierUserId, auth.userId), eq(tillSessions.status, 'open'))).limit(1))[0];
        if (openTill) {
          await tx.insert(tillTransactions).values({
            hotelId: auth.hotelId, tillSessionId: openTill.id,
            transactionType: 'cash_sale', amount: body.amount.toFixed(2), direction: 'in',
            referenceType: 'event_payment', referenceId: payment.id,
            description: `Event ${b.bookingNumber} cash payment`,
            performedByUserId: auth.userId
          });
        }
      }

      await getBookingTotals(tx, auth.hotelId, id);
      return payment;
    });
    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'events.payment.record', entityType: 'event_payment', entityId: result.id,
      after: { bookingId: id, amount: body.amount, method: body.method }
    });
    return c.json({ data: result }, 201);
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

const expenseSchema = z.object({
  description: z.string().trim().min(1).max(200),
  amount: z.number().positive(),
  paymentSource: z.enum(['cash_till', 'cash_office', 'bank', 'credit']),
  reference: z.string().trim().max(120).nullable().optional()
});
eventsRoutes.post('/bookings/:id/expenses', requirePermission('events.manage'), zValidator('json', expenseSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id'); const body = c.req.valid('json');
  try {
    const result = await db.transaction(async (tx) => {
      const b = (await tx.select().from(eventBookings)
        .where(and(eq(eventBookings.id, id), eq(eventBookings.hotelId, auth.hotelId))).limit(1))[0];
      if (!b) throw new BusinessError('Booking not found');
      if (b.status === 'cancelled') throw new BusinessError('Booking cancelled');

      const ins = await tx.insert(eventExpenses).values({
        hotelId: auth.hotelId, bookingId: id,
        description: body.description, amount: body.amount.toFixed(2),
        paymentSource: body.paymentSource, reference: body.reference ?? null,
        recordedByUserId: auth.userId
      }).returning();
      const exp = ins[0]!;

      let crAcct: string;
      let tillSessionId: string | null = null;
      if (body.paymentSource === 'cash_till') {
        const openTill = (await tx.select().from(tillSessions)
          .where(and(eq(tillSessions.hotelId, auth.hotelId), eq(tillSessions.cashierUserId, auth.userId), eq(tillSessions.status, 'open'))).limit(1))[0];
        if (!openTill) throw new BusinessError('No open till — open a till or use cash_office source');
        tillSessionId = openTill.id;
        crAcct = '1000';
        await tx.insert(tillTransactions).values({
          hotelId: auth.hotelId, tillSessionId: openTill.id,
          transactionType: 'cash_expense', amount: body.amount.toFixed(2), direction: 'out',
          referenceType: 'event_expense', referenceId: exp.id,
          description: `Event ${b.bookingNumber}: ${body.description}`,
          performedByUserId: auth.userId
        });
      } else if (body.paymentSource === 'cash_office') crAcct = '1005';
      else if (body.paymentSource === 'bank') crAcct = '1030';
      else crAcct = '2000';

      await postJournalEntry(tx, {
        hotelId: auth.hotelId,
        description: `Event ${b.bookingNumber} expense: ${body.description}`,
        referenceType: 'event_expense', referenceId: exp.id,
        postedByUserId: auth.userId,
        lines: [
          { accountCode: '5150', debit: body.amount, memo: body.description },
          { accountCode: crAcct, credit: body.amount, memo: body.description }
        ]
      });

      await getBookingTotals(tx, auth.hotelId, id);
      return exp;
    });
    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'events.expense.record', entityType: 'event_expense', entityId: result.id,
      after: { bookingId: id, amount: body.amount, source: body.paymentSource }
    });
    return c.json({ data: result }, 201);
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

eventsRoutes.post('/bookings/:id/complete', requirePermission('events.manage'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id');
  try {
    const result = await db.transaction(async (tx) => {
      const b = (await tx.select().from(eventBookings)
        .where(and(eq(eventBookings.id, id), eq(eventBookings.hotelId, auth.hotelId))).limit(1))[0];
      if (!b) throw new BusinessError('Booking not found');
      if (b.status !== 'booked') throw new BusinessError('Only booked events can be completed');
      const totals = await getBookingTotals(tx, auth.hotelId, id);
      if (totals.quoted <= 0) throw new BusinessError('Add services before completing the event');
      if (totals.paid > totals.quoted + 0.009) {
        throw new BusinessError(`Overpaid (${totals.paid} paid, ${totals.quoted} total). Reconcile excess first.`);
      }

      const jeLines: any[] = [];
      if (totals.paid > 0.009) jeLines.push({ accountCode: '2100', debit: totals.paid, memo: `Deposits applied ${b.bookingNumber}` });
      if (totals.quoted - totals.paid > 0.009) jeLines.push({ accountCode: '1100', debit: totals.quoted - totals.paid, memo: `Balance due ${b.bookingNumber}` });
      jeLines.push({ accountCode: '4030', credit: totals.quoted, memo: `Event ${b.bookingNumber} revenue` });

      const entry = await postJournalEntry(tx, {
        hotelId: auth.hotelId,
        description: `Event ${b.bookingNumber} completed — revenue recognized`,
        referenceType: 'event_booking', referenceId: id,
        postedByUserId: auth.userId, lines: jeLines
      });

      await tx.update(eventBookings).set({
        status: 'completed', completedAt: new Date(), updatedAt: new Date()
      }).where(eq(eventBookings.id, id));

      return { quoted: totals.quoted, paid: totals.paid, balance: totals.quoted - totals.paid, entry };
    });
    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'events.booking.complete', entityType: 'event_booking', entityId: id,
      after: { quoted: result.quoted, entryNumber: (result.entry as any).entryNumber }
    });
    return c.json({ ok: true, data: result });
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

eventsRoutes.post('/bookings/:id/cancel', requirePermission('events.manage'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id');
  const body = await c.req.json().catch(() => ({} as any));
  const reason = typeof body?.reason === 'string' ? body.reason.trim() || null : null;
  try {
    await db.transaction(async (tx) => {
      const b = (await tx.select().from(eventBookings)
        .where(and(eq(eventBookings.id, id), eq(eventBookings.hotelId, auth.hotelId))).limit(1))[0];
      if (!b) throw new BusinessError('Booking not found');
      if (b.status !== 'booked') throw new BusinessError('Only booked events can be cancelled');
      const totals = await getBookingTotals(tx, auth.hotelId, id);
      if (totals.paid > 0.009) throw new BusinessError('Cannot cancel — refund deposits first (manual JE) or complete the event');
      await tx.update(eventBookings).set({
        status: 'cancelled', cancelledAt: new Date(), cancelReason: reason, updatedAt: new Date()
      }).where(eq(eventBookings.id, id));
    });
    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'events.booking.cancel', entityType: 'event_booking', entityId: id, after: { reason }
    });
    return c.json({ ok: true });
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});