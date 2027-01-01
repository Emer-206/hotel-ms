import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, asc, desc, eq } from 'drizzle-orm';
import {
  cashHandovers, orders, tillSessions, tillTransactions, users
} from '@hms/db';
import type { AppEnv } from '../types';
import { requireAuth, requirePermission } from '../middleware/auth';
import { writeAudit } from '../lib/audit';
import { BusinessError, nextDocumentNumber } from '../lib/stock';
import { postJournalEntry } from '@hms/accounting';

export const tillRoutes = new Hono<AppEnv>();
tillRoutes.use('*', requireAuth);

const openSessionSchema = z.object({
  openingFloat: z.number().nonnegative(),
  businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().trim().max(500).nullable().optional()
});

const closeSessionSchema = z.object({
  countedClosing: z.number().nonnegative(),
  varianceReason: z.string().trim().max(500).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional()
});

const transactionSchema = z.object({
  transactionType: z.enum([
    'cash_receipt', 'cash_expense', 'cash_refund',
    'transfer_to_bank', 'transfer_to_office',
    'transfer_from_office', 'transfer_from_bank',
    'adjustment_in', 'adjustment_out'
  ]),
  amount: z.number().positive(),
  description: z.string().trim().min(1).max(300),
  reference: z.string().trim().max(120).nullable().optional()
});

const handoverCreateSchema = z.object({
  amount: z.number().positive(),
  orderId: z.string().uuid().nullable().optional(),
  paymentId: z.string().uuid().nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional()
});

async function computeSessionSummary(db: any, hotelId: string, sessionId: string) {
  const sessionRow = (await db.select().from(tillSessions)
    .where(and(eq(tillSessions.id, sessionId), eq(tillSessions.hotelId, hotelId))).limit(1))[0];
  if (!sessionRow) return null;

  const transactions = await db.select().from(tillTransactions)
    .where(eq(tillTransactions.tillSessionId, sessionId))
    .orderBy(asc(tillTransactions.occurredAt));

  const breakdown: Record<string, number> = {};
  let totalIn = 0;
  let totalOut = 0;
  for (const t of transactions as any[]) {
    const amt = Number(t.amount);
    breakdown[t.transactionType] = (breakdown[t.transactionType] ?? 0) + amt;
    if (t.direction === 'in') totalIn += amt;
    else totalOut += amt;
  }
  const openingFloat = Number(sessionRow.openingFloat);
  const expectedClosing = openingFloat + totalIn - totalOut;
  const countedClosing = sessionRow.countedClosing != null ? Number(sessionRow.countedClosing) : null;
  const variance = countedClosing !== null ? countedClosing - expectedClosing : null;

  return {
    session: { ...sessionRow, openingFloat, expectedClosing, countedClosing, variance },
    transactions: (transactions as any[]).map((t) => ({ ...t, amount: Number(t.amount) })),
    summary: { openingFloat, totalIn, totalOut, expectedClosing, countedClosing, variance, breakdown }
  };
}

tillRoutes.get('/sessions', requirePermission('cashier.till.open'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const status = c.req.query('status');
  const conditions = [eq(tillSessions.hotelId, auth.hotelId)];
  if (status) conditions.push(eq(tillSessions.status, status));
  const rows = await db.select({
    id: tillSessions.id, tillNumber: tillSessions.tillNumber,
    cashierUserId: tillSessions.cashierUserId, cashierName: users.email,
    status: tillSessions.status, openingFloat: tillSessions.openingFloat,
    expectedClosing: tillSessions.expectedClosing,
    countedClosing: tillSessions.countedClosing, variance: tillSessions.variance,
    openedAt: tillSessions.openedAt, closedAt: tillSessions.closedAt
  }).from(tillSessions)
    .leftJoin(users, eq(tillSessions.cashierUserId, users.id))
    .where(and(...conditions))
    .orderBy(desc(tillSessions.openedAt))
    .limit(50);

  return c.json({
    data: rows.map((r) => ({
      ...r,
      openingFloat: Number(r.openingFloat),
      expectedClosing: r.expectedClosing != null ? Number(r.expectedClosing) : null,
      countedClosing: r.countedClosing != null ? Number(r.countedClosing) : null,
      variance: r.variance != null ? Number(r.variance) : null
    }))
  });
});

tillRoutes.get('/sessions/current', requirePermission('cashier.till.open'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const rows = await db.select().from(tillSessions)
    .where(and(
      eq(tillSessions.hotelId, auth.hotelId),
      eq(tillSessions.cashierUserId, auth.userId),
      eq(tillSessions.status, 'open')
    )).limit(1);
  if (!rows[0]) return c.json({ data: null });
  return c.json({ data: await computeSessionSummary(db, auth.hotelId, rows[0].id) });
});

tillRoutes.get('/sessions/:id', requirePermission('cashier.till.open'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const summary = await computeSessionSummary(db, auth.hotelId, c.req.param('id'));
  if (!summary) return c.json({ error: 'Session not found' }, 404);
  return c.json({ data: summary });
});

tillRoutes.post('/sessions/open', requirePermission('cashier.till.open'), zValidator('json', openSessionSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');
  try {
    const result = await db.transaction(async (tx) => {
      const existing = await tx.select().from(tillSessions)
        .where(and(
          eq(tillSessions.hotelId, auth.hotelId),
          eq(tillSessions.cashierUserId, auth.userId),
          eq(tillSessions.status, 'open')
        )).limit(1);
      if (existing[0]) throw new BusinessError('You already have an open till session');
      const tillNumber = await nextDocumentNumber(tx, tillSessions, tillSessions.tillNumber, auth.hotelId, 'TILL');
      const businessDate = body.businessDate ?? new Date().toISOString().slice(0, 10);
      const inserted = await tx.insert(tillSessions).values({
        hotelId: auth.hotelId, tillNumber,
        businessDate,
        cashierUserId: auth.userId, status: 'open',
        openingFloat: body.openingFloat.toFixed(2),
        notes: body.notes ?? null
      }).returning();
      return inserted[0]!;
    });
    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'till.session.open', entityType: 'till_session',
      entityId: result.id, after: { tillNumber: result.tillNumber, openingFloat: result.openingFloat }
    });
    return c.json({ data: result }, 201);
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 409);
    throw err;
  }
});

tillRoutes.post('/sessions/:id/close', requirePermission('cashier.till.close'), zValidator('json', closeSessionSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  try {
    await db.transaction(async (tx) => {
      const session = (await tx.select().from(tillSessions)
        .where(and(eq(tillSessions.id, id), eq(tillSessions.hotelId, auth.hotelId))).limit(1))[0];
      if (!session) throw new BusinessError('Session not found');
      if (session.status !== 'open') throw new BusinessError('Session already closed');

      const transactions = await tx.select().from(tillTransactions)
        .where(eq(tillTransactions.tillSessionId, id));
      let totalIn = 0, totalOut = 0;
      for (const t of transactions as any[]) {
        if (t.direction === 'in') totalIn += Number(t.amount);
        else totalOut += Number(t.amount);
      }
      const expected = Number(session.openingFloat) + totalIn - totalOut;
      const variance = body.countedClosing - expected;

      await tx.update(tillSessions).set({
        status: 'closed',
        expectedClosing: expected.toFixed(2),
        countedClosing: body.countedClosing.toFixed(2),
        variance: variance.toFixed(2),
        varianceReason: body.varianceReason ?? null,
        notes: body.notes !== undefined ? body.notes : session.notes,
        closedByUserId: auth.userId,
        closedAt: new Date(),
        updatedAt: new Date()
      }).where(eq(tillSessions.id, id));

      if (Math.abs(variance) > 0.009) {
        const absVar = Math.abs(variance);
        const jeLines = variance < 0
          ? [{ accountCode: '5180', debit: absVar, memo: `Shortage ${session.tillNumber}` }, { accountCode: '1000', credit: absVar, memo: `Till ${session.tillNumber}` }]
          : [{ accountCode: '1000', debit: absVar, memo: `Till ${session.tillNumber}` }, { accountCode: '4040', credit: absVar, memo: `Surplus ${session.tillNumber}` }];
        await postJournalEntry(tx, {
          hotelId: auth.hotelId,
          description: `Till ${session.tillNumber} close variance`,
          referenceType: 'till_session',
          referenceId: id,
          postedByUserId: auth.userId,
          lines: jeLines
        });
      }
    });
    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'till.session.close', entityType: 'till_session',
      entityId: id, after: body
    });
    return c.json({ ok: true });
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

tillRoutes.post('/sessions/:id/transactions', requirePermission('cashier.payment.record'), zValidator('json', transactionSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const isIn = ['cash_receipt', 'transfer_from_office', 'transfer_from_bank', 'adjustment_in'].includes(body.transactionType);
  const direction = isIn ? 'in' : 'out';
  try {
    const result = await db.transaction(async (tx) => {
      const rows = await tx.select().from(tillSessions)
        .where(and(eq(tillSessions.id, id), eq(tillSessions.hotelId, auth.hotelId))).limit(1);
      if (!rows[0]) throw new BusinessError('Session not found');
      if (rows[0].status !== 'open') throw new BusinessError('Session is closed');
      const inserted = await tx.insert(tillTransactions).values({
        hotelId: auth.hotelId, tillSessionId: id,
        transactionType: body.transactionType,
        amount: body.amount.toFixed(2),
        direction,
        referenceType: 'manual', referenceId: null,
        description: body.reference ? `${body.description} (ref: ${body.reference})` : body.description,
        performedByUserId: auth.userId
      }).returning();

      const acctMap: Record<string, { dr: string; cr: string }> = {
        cash_expense: { dr: '5150', cr: '1000' },
        cash_refund: { dr: '4010', cr: '1000' },
        transfer_to_bank: { dr: '1030', cr: '1000' },
        transfer_to_office: { dr: '1005', cr: '1000' },
        transfer_from_office: { dr: '1000', cr: '1005' },
        transfer_from_bank: { dr: '1000', cr: '1030' },
        cash_receipt: { dr: '1000', cr: '4040' },
        adjustment_in: { dr: '1000', cr: '4040' },
        adjustment_out: { dr: '5180', cr: '1000' }
      };
      const map = acctMap[body.transactionType];
      if (map) {
        await postJournalEntry(tx, {
          hotelId: auth.hotelId,
          description: `Till: ${body.description}`,
          referenceType: 'till_transaction',
          referenceId: inserted[0]!.id,
          postedByUserId: auth.userId,
          lines: [
            { accountCode: map.dr, debit: body.amount, memo: body.description },
            { accountCode: map.cr, credit: body.amount, memo: body.description }
          ]
        });
      }
      return inserted[0]!;
    });
    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'till.transaction.create', entityType: 'till_transaction',
      entityId: result.id, after: { type: body.transactionType, amount: body.amount }
    });
    return c.json({ data: result }, 201);
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

tillRoutes.get('/handovers', requirePermission('cashier.handover'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const status = c.req.query('status');
  const conditions = [eq(cashHandovers.hotelId, auth.hotelId)];
  if (status) conditions.push(eq(cashHandovers.status, status));
  const rows = await db.select({
    id: cashHandovers.id, handoverNumber: cashHandovers.handoverNumber,
    fromUserId: cashHandovers.fromUserId, fromUserEmail: users.email,
    toUserId: cashHandovers.toUserId, amount: cashHandovers.amount,
    status: cashHandovers.status, orderId: cashHandovers.orderId,
    orderNumber: orders.orderNumber, notes: cashHandovers.notes,
    collectedAt: cashHandovers.collectedAt, confirmedAt: cashHandovers.confirmedAt
  }).from(cashHandovers)
    .leftJoin(users, eq(cashHandovers.fromUserId, users.id))
    .leftJoin(orders, eq(cashHandovers.orderId, orders.id))
    .where(and(...conditions))
    .orderBy(desc(cashHandovers.collectedAt))
    .limit(100);
  return c.json({ data: rows.map((r) => ({ ...r, amount: Number(r.amount) })) });
});

tillRoutes.post('/handovers', requirePermission('pos.payment.record'), zValidator('json', handoverCreateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');
  try {
    const result = await db.transaction(async (tx) => {
      const handoverNumber = await nextDocumentNumber(tx, cashHandovers, cashHandovers.handoverNumber, auth.hotelId, 'HND');
      const inserted = await tx.insert(cashHandovers).values({
        hotelId: auth.hotelId, handoverNumber,
        fromUserId: auth.userId,
        amount: body.amount.toFixed(2),
        status: 'pending',
        orderId: body.orderId ?? null,
        paymentId: body.paymentId ?? null,
        notes: body.notes ?? null
      }).returning();
      return inserted[0]!;
    });
    return c.json({ data: result }, 201);
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

tillRoutes.post('/handovers/:id/confirm', requirePermission('cashier.handover'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  try {
    await db.transaction(async (tx) => {
      const handover = (await tx.select().from(cashHandovers)
        .where(and(eq(cashHandovers.id, id), eq(cashHandovers.hotelId, auth.hotelId))).limit(1))[0];
      if (!handover) throw new BusinessError('Handover not found');
      if (handover.status !== 'pending') throw new BusinessError('Handover already processed');

      const openTill = (await tx.select().from(tillSessions)
        .where(and(
          eq(tillSessions.hotelId, auth.hotelId),
          eq(tillSessions.cashierUserId, auth.userId),
          eq(tillSessions.status, 'open')
        )).limit(1))[0];
      if (!openTill) throw new BusinessError('Open a till session before confirming handovers');

      await tx.insert(tillTransactions).values({
        hotelId: auth.hotelId,
        tillSessionId: openTill.id,
        transactionType: 'handover_in',
        amount: handover.amount,
        direction: 'in',
        referenceType: 'handover',
        referenceId: handover.id,
        description: `Handover ${handover.handoverNumber} from waiter`,
        performedByUserId: auth.userId
      });
      await tx.update(cashHandovers).set({
        status: 'confirmed',
        toUserId: auth.userId,
        tillSessionId: openTill.id,
        confirmedAt: new Date()
      }).where(eq(cashHandovers.id, id));
    });
    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'till.handover.confirm', entityType: 'cash_handover', entityId: id
    });
    return c.json({ ok: true });
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

tillRoutes.post('/handovers/:id/cancel', requirePermission('cashier.handover'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  try {
    await db.transaction(async (tx) => {
      const rows = await tx.select().from(cashHandovers)
        .where(and(eq(cashHandovers.id, id), eq(cashHandovers.hotelId, auth.hotelId))).limit(1);
      if (!rows[0]) throw new BusinessError('Handover not found');
      if (rows[0].status !== 'pending') throw new BusinessError('Cannot cancel');
      await tx.update(cashHandovers).set({ status: 'cancelled' }).where(eq(cashHandovers.id, id));
    });
    return c.json({ ok: true });
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});