import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  accountingPeriods,
  accounts,
  approvalRequests,
  journalEntries,
  journalLines,
  orders,
  payments,
  tillSessions,
  tillTransactions,
  users
} from '@hms/db';
import { AccountingError, postJournalEntry, reverseJournalEntry } from '@hms/accounting';
import type { AppEnv } from '../types';
import { requireAuth, requirePermission } from '../middleware/auth';
import { writeAudit } from '../lib/audit';
import { BusinessError } from '../lib/stock';

export const accountingRoutes = new Hono<AppEnv>();
accountingRoutes.use('*', requireAuth);

const accountSchema = z.object({
  code: z.string().trim().min(1).max(20),
  name: z.string().trim().min(1).max(120),
  type: z.enum(['asset', 'liability', 'equity', 'revenue', 'expense']),
  normalBalance: z.enum(['debit', 'credit'])
});

const accountUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  isActive: z.boolean().optional()
});

accountingRoutes.get('/accounts', requirePermission('accounting.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const rows = await db.select().from(accounts)
    .where(eq(accounts.hotelId, auth.hotelId))
    .orderBy(asc(accounts.code));
  return c.json({ data: rows });
});

accountingRoutes.post('/accounts', requirePermission('accounting.post'), zValidator('json', accountSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');
  const dup = await db.select({ id: accounts.id }).from(accounts)
    .where(and(eq(accounts.hotelId, auth.hotelId), eq(accounts.code, body.code))).limit(1);
  if (dup[0]) return c.json({ error: 'Account code already exists' }, 409);
  const inserted = await db.insert(accounts).values({
    hotelId: auth.hotelId,
    code: body.code,
    name: body.name,
    type: body.type,
    normalBalance: body.normalBalance
  }).returning();
  await writeAudit(c, {
    hotelId: auth.hotelId, userId: auth.userId,
    action: 'accounting.account.create', entityType: 'account',
    entityId: inserted[0]!.id, after: inserted[0]
  });
  return c.json({ data: inserted[0] }, 201);
});

accountingRoutes.patch('/accounts/:id', requirePermission('accounting.post'), zValidator('json', accountUpdateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const before = await db.select().from(accounts)
    .where(and(eq(accounts.id, id), eq(accounts.hotelId, auth.hotelId))).limit(1);
  if (!before[0]) return c.json({ error: 'Account not found' }, 404);
  const patch: Record<string, unknown> = {};
  if (body.name !== undefined) patch.name = body.name;
  if (body.isActive !== undefined) patch.isActive = body.isActive;
  if (Object.keys(patch).length) await db.update(accounts).set(patch as any).where(eq(accounts.id, id));
  await writeAudit(c, {
    hotelId: auth.hotelId, userId: auth.userId,
    action: 'accounting.account.update', entityType: 'account',
    entityId: id, before: before[0], after: body
  });
  return c.json({ ok: true });
});

const journalLineSchema = z.object({
  accountCode: z.string().trim().optional(),
  accountId: z.string().uuid().optional(),
  debit: z.number().nonnegative().optional(),
  credit: z.number().nonnegative().optional(),
  memo: z.string().trim().max(200).nullable().optional()
});

const journalCreateSchema = z.object({
  entryDate: z.string().datetime().optional(),
  description: z.string().trim().min(1).max(300),
  referenceType: z.string().trim().max(50).nullable().optional(),
  referenceId: z.string().uuid().nullable().optional(),
  lines: z.array(journalLineSchema).min(2)
});

accountingRoutes.get('/journal-entries', requirePermission('accounting.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const from = c.req.query('from');
  const to = c.req.query('to');
  const limitParam = Number(c.req.query('limit') ?? '100');
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(1, Math.trunc(limitParam)), 300) : 100;

  const conditions = [eq(journalEntries.hotelId, auth.hotelId)];
  if (from) conditions.push(gte(journalEntries.entryDate, new Date(from)));
  if (to) conditions.push(lte(journalEntries.entryDate, new Date(to)));

  const rows = await db.select().from(journalEntries)
    .where(and(...conditions))
    .orderBy(desc(journalEntries.entryDate), desc(journalEntries.createdAt))
    .limit(limit);
  return c.json({ data: rows });
});

accountingRoutes.get('/journal-entries/:id', requirePermission('accounting.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const entryRows = await db.select().from(journalEntries)
    .where(and(eq(journalEntries.id, id), eq(journalEntries.hotelId, auth.hotelId))).limit(1);
  if (!entryRows[0]) return c.json({ error: 'Journal entry not found' }, 404);

  const lineRows = await db.select({
    id: journalLines.id,
    accountId: journalLines.accountId,
    accountCode: accounts.code,
    accountName: accounts.name,
    accountType: accounts.type,
    debit: journalLines.debit,
    credit: journalLines.credit,
    memo: journalLines.memo
  }).from(journalLines)
    .innerJoin(accounts, eq(journalLines.accountId, accounts.id))
    .where(eq(journalLines.journalEntryId, id))
    .orderBy(asc(accounts.code));

  return c.json({
    entry: entryRows[0],
    lines: lineRows.map((l) => ({ ...l, debit: Number(l.debit), credit: Number(l.credit) }))
  });
});

accountingRoutes.post('/journal-entries', requirePermission('accounting.post'), zValidator('json', journalCreateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');

  try {
    const entry = await db.transaction(async (tx) => {
      return postJournalEntry(tx, {
        hotelId: auth.hotelId,
        entryDate: body.entryDate ? new Date(body.entryDate) : undefined,
        description: body.description,
        referenceType: body.referenceType ?? 'manual',
        referenceId: body.referenceId ?? null,
        postedByUserId: auth.userId,
        lines: body.lines
      });
    });

    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'accounting.journal.post', entityType: 'journal_entry',
      entityId: entry.id, after: { entryNumber: entry.entryNumber, description: entry.description }
    });
    return c.json({ data: entry }, 201);
  } catch (err) {
    if (err instanceof AccountingError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

const reversalReqSchema = z.object({ reason: z.string().trim().min(3).max(500) });

accountingRoutes.post('/journal-entries/:id/reversal-request', requirePermission('accounting.reverse'), zValidator('json', reversalReqSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');

  const entryRows = await db.select().from(journalEntries)
    .where(and(eq(journalEntries.id, id), eq(journalEntries.hotelId, auth.hotelId))).limit(1);
  if (!entryRows[0]) return c.json({ error: 'Journal entry not found' }, 404);
  if (entryRows[0].status === 'reversed') return c.json({ error: 'Entry already reversed' }, 409);

  const inserted = await db.insert(approvalRequests).values({
    hotelId: auth.hotelId,
    requestType: 'journal_reversal',
    entityType: 'journal_entry',
    entityId: id,
    reason: body.reason,
    requestedByUserId: auth.userId
  }).returning();

  await writeAudit(c, {
    hotelId: auth.hotelId, userId: auth.userId,
    action: 'accounting.reversal.request', entityType: 'approval_request',
    entityId: inserted[0]!.id, after: { entryId: id, reason: body.reason }
  });
  return c.json({ data: inserted[0] }, 201);
});

accountingRoutes.get('/approvals', requirePermission('approvals.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const status = c.req.query('status');
  const requester = alias(users, 'requester');
  const decider = alias(users, 'decider');

  const conditions = [eq(approvalRequests.hotelId, auth.hotelId)];
  if (status) conditions.push(eq(approvalRequests.status, status));

  const rows = await db.select({
    id: approvalRequests.id,
    requestType: approvalRequests.requestType,
    entityType: approvalRequests.entityType,
    entityId: approvalRequests.entityId,
    amount: approvalRequests.amount,
    reason: approvalRequests.reason,
    status: approvalRequests.status,
    requestedByUserId: approvalRequests.requestedByUserId,
    requestedByEmail: requester.email,
    decidedByUserId: approvalRequests.decidedByUserId,
    decidedByEmail: decider.email,
    decidedAt: approvalRequests.decidedAt,
    decisionNotes: approvalRequests.decisionNotes,
    createdAt: approvalRequests.createdAt
  }).from(approvalRequests)
    .leftJoin(requester, eq(approvalRequests.requestedByUserId, requester.id))
    .leftJoin(decider, eq(approvalRequests.decidedByUserId, decider.id))
    .where(and(...conditions))
    .orderBy(desc(approvalRequests.createdAt))
    .limit(100);

  return c.json({ data: rows.map((r) => ({ ...r, amount: r.amount != null ? Number(r.amount) : null })) });
});

accountingRoutes.post('/approvals/:id/approve', requirePermission('approvals.decide'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => ({} as any));
  const decisionNotes = typeof body?.decisionNotes === 'string' ? body.decisionNotes.trim() || null : null;

  try {
    const result = await db.transaction(async (tx) => {
      const rows = await tx.select().from(approvalRequests)
        .where(and(eq(approvalRequests.id, id), eq(approvalRequests.hotelId, auth.hotelId))).limit(1);
      const req = rows[0];
      if (!req) throw new BusinessError('Approval request not found');
      if (req.status !== 'pending') throw new BusinessError('Request already decided');

      let reversal: any = null;
      if (req.requestType === 'journal_reversal' && req.entityId) {
        reversal = await reverseJournalEntry(tx, {
          hotelId: auth.hotelId,
          entryId: req.entityId,
          reason: req.reason,
          postedByUserId: auth.userId
        });
      }

      if (req.requestType === 'payment_reversal' && req.entityId) {
        const pay = (await tx.select().from(payments)
          .where(and(eq(payments.id, req.entityId), eq(payments.hotelId, auth.hotelId))).limit(1))[0];
        if (!pay) throw new BusinessError('Payment not found');
        if (pay.status === 'reversed') throw new BusinessError('Payment already reversed');

        if (pay.method !== 'credit') {
          const origJE = (await tx.select().from(journalEntries)
            .where(and(
              eq(journalEntries.hotelId, auth.hotelId),
              eq(journalEntries.referenceType, 'payment'),
              eq(journalEntries.referenceId, pay.id)
            )).limit(1))[0];
          if (origJE && origJE.status !== 'reversed') {
            reversal = await reverseJournalEntry(tx, {
              hotelId: auth.hotelId,
              entryId: origJE.id,
              reason: req.reason,
              postedByUserId: auth.userId
            });
          }
        }

        await tx.update(payments).set({
          status: 'reversed',
          reversedAt: new Date(),
          reversedByUserId: auth.userId
        }).where(eq(payments.id, pay.id));

        if (pay.orderId) {
          const ord = (await tx.select().from(orders)
            .where(and(eq(orders.id, pay.orderId), eq(orders.hotelId, auth.hotelId))).limit(1))[0];
          if (ord) {
            const newPaid = Math.max(0, Number(ord.paidAmount) - Number(pay.amount));
            const total = Number(ord.total);
            const newBalance = Math.max(0, total - newPaid);
            const ps = newBalance <= 0.0001 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';
            const newStatus = ps === 'paid' ? 'paid' : (ord.status === 'paid' ? 'served' : ord.status);
            await tx.update(orders).set({
              paidAmount: newPaid.toFixed(2),
              balanceDue: newBalance.toFixed(2),
              paymentStatus: ps,
              status: newStatus,
              updatedAt: new Date()
            }).where(eq(orders.id, pay.orderId));
          }

          if (pay.method === 'cash') {
            const openTill = (await tx.select().from(tillSessions)
              .where(and(
                eq(tillSessions.hotelId, auth.hotelId),
                eq(tillSessions.cashierUserId, auth.userId),
                eq(tillSessions.status, 'open')
              )).limit(1))[0];
            if (openTill) {
              await tx.insert(tillTransactions).values({
                hotelId: auth.hotelId,
                tillSessionId: openTill.id,
                transactionType: 'cash_refund',
                amount: pay.amount,
                direction: 'out',
                referenceType: 'payment_reversal',
                referenceId: pay.id,
                description: `Payment reversal: ${req.reason}`,
                performedByUserId: auth.userId
              });
            }
          }
        }
      }

      await tx.update(approvalRequests).set({
        status: 'approved',
        decidedByUserId: auth.userId,
        decidedAt: new Date(),
        decisionNotes,
        updatedAt: new Date()
      }).where(eq(approvalRequests.id, id));

      return { request: req, reversal };
    });

    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'accounting.approval.approve', entityType: 'approval_request',
      entityId: id, after: { requestType: result.request.requestType, reversalId: result.reversal?.id ?? null }
    });
    return c.json({ ok: true, data: result });
  } catch (err) {
    if (err instanceof BusinessError || err instanceof AccountingError) {
      return c.json({ error: err.message }, 400);
    }
    throw err;
  }
});

accountingRoutes.post('/approvals/:id/reject', requirePermission('approvals.decide'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => ({} as any));
  const decisionNotes = typeof body?.decisionNotes === 'string' ? body.decisionNotes.trim() || null : null;

  const rows = await db.select().from(approvalRequests)
    .where(and(eq(approvalRequests.id, id), eq(approvalRequests.hotelId, auth.hotelId))).limit(1);
  if (!rows[0]) return c.json({ error: 'Approval request not found' }, 404);
  if (rows[0].status !== 'pending') return c.json({ error: 'Request already decided' }, 409);

  await db.update(approvalRequests).set({
    status: 'rejected',
    decidedByUserId: auth.userId,
    decidedAt: new Date(),
    decisionNotes,
    updatedAt: new Date()
  }).where(eq(approvalRequests.id, id));

  await writeAudit(c, {
    hotelId: auth.hotelId, userId: auth.userId,
    action: 'accounting.approval.reject', entityType: 'approval_request',
    entityId: id, after: { decisionNotes }
  });
  return c.json({ ok: true });
});

accountingRoutes.get('/reports/trial-balance', requirePermission('reports.financial'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');

  const accountRows = await db.select().from(accounts)
    .where(eq(accounts.hotelId, auth.hotelId))
    .orderBy(asc(accounts.code));

  const balanceRows = await db.select({
    accountId: journalLines.accountId,
    debit: sql<string>`coalesce(sum(${journalLines.debit}), 0)`,
    credit: sql<string>`coalesce(sum(${journalLines.credit}), 0)`
  }).from(journalLines)
    .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
    .where(eq(journalEntries.hotelId, auth.hotelId))
    .groupBy(journalLines.accountId);

  const byAccount = new Map(balanceRows.map((r) => [r.accountId, { debit: Number(r.debit), credit: Number(r.credit) }]));
  let totalDebit = 0;
  let totalCredit = 0;

  const data = accountRows.map((a) => {
    const b = byAccount.get(a.id) ?? { debit: 0, credit: 0 };
    totalDebit += b.debit;
    totalCredit += b.credit;
    return {
      accountId: a.id,
      code: a.code,
      name: a.name,
      type: a.type,
      normalBalance: a.normalBalance,
      debit: b.debit,
      credit: b.credit,
      net: b.debit - b.credit
    };
  });

  return c.json({
    data,
    summary: {
      totalDebit,
      totalCredit,
      difference: Math.round((totalDebit - totalCredit) * 100) / 100
    }
  });
});

const periodSchema = z.object({
  name: z.string().trim().min(1).max(120),
  startDate: z.string().datetime(),
  endDate: z.string().datetime()
});

accountingRoutes.get('/periods', requirePermission('accounting.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const rows = await db.select().from(accountingPeriods)
    .where(eq(accountingPeriods.hotelId, auth.hotelId))
    .orderBy(desc(accountingPeriods.startDate));
  return c.json({ data: rows });
});

accountingRoutes.post('/periods', requirePermission('accounting.post'), zValidator('json', periodSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');
  const inserted = await db.insert(accountingPeriods).values({
    hotelId: auth.hotelId,
    name: body.name,
    startDate: new Date(body.startDate),
    endDate: new Date(body.endDate)
  }).returning();
  return c.json({ data: inserted[0] }, 201);
});

accountingRoutes.post('/periods/:id/close', requirePermission('accounting.post'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const rows = await db.select().from(accountingPeriods)
    .where(and(eq(accountingPeriods.id, id), eq(accountingPeriods.hotelId, auth.hotelId))).limit(1);
  if (!rows[0]) return c.json({ error: 'Period not found' }, 404);
  if (rows[0].status === 'closed') return c.json({ error: 'Period already closed' }, 409);
  await db.update(accountingPeriods).set({
    status: 'closed',
    closedByUserId: auth.userId,
    closedAt: new Date()
  }).where(eq(accountingPeriods.id, id));
  return c.json({ ok: true });
});

// ---------- General Ledger (per-account running balance) ----------
accountingRoutes.get('/reports/general-ledger', requirePermission('accounting.view'), async (c) => {
  const auth = c.get('auth');
  const db: any = c.get('db');
  const accountId = c.req.query('accountId');
  const accountCode = c.req.query('accountCode');
  const from = c.req.query('from');
  const to = c.req.query('to');

  let acct: any = null;
  if (accountId) {
    acct = (await db.select().from(accounts)
      .where(and(eq(accounts.id, accountId), eq(accounts.hotelId, auth.hotelId))).limit(1))[0];
  } else if (accountCode) {
    acct = (await db.select().from(accounts)
      .where(and(eq(accounts.code, accountCode), eq(accounts.hotelId, auth.hotelId))).limit(1))[0];
  }
  if (!acct) return c.json({ error: 'Account not found' }, 404);

  const conditions: any[] = [eq(journalEntries.hotelId, auth.hotelId), eq(journalLines.accountId, acct.id)];
  if (from) conditions.push(gte(journalEntries.entryDate, new Date(from)));
  if (to) conditions.push(lte(journalEntries.entryDate, new Date(to)));

  const rows: any[] = await db.select({
    lineId: journalLines.id,
    entryId: journalEntries.id,
    entryNumber: journalEntries.entryNumber,
    entryDate: journalEntries.entryDate,
    description: journalEntries.description,
    referenceType: journalEntries.referenceType,
    status: journalEntries.status,
    debit: journalLines.debit,
    credit: journalLines.credit,
    memo: journalLines.memo
  }).from(journalLines)
    .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
    .where(and(...conditions))
    .orderBy(asc(journalEntries.entryDate), asc(journalEntries.createdAt));

  let openingDebit = 0, openingCredit = 0;
  if (from) {
    const obRows: any[] = await db.select({
      debit: sql<string>`coalesce(sum(${journalLines.debit}), 0)`,
      credit: sql<string>`coalesce(sum(${journalLines.credit}), 0)`
    }).from(journalLines)
      .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
      .where(and(
        eq(journalEntries.hotelId, auth.hotelId),
        eq(journalLines.accountId, acct.id),
        sql`${journalEntries.entryDate} < ${new Date(from)}`
      ));
    openingDebit = Number(obRows[0]?.debit ?? 0);
    openingCredit = Number(obRows[0]?.credit ?? 0);
  }

  const isDebitNormal = acct.normalBalance === 'debit';
  let running = isDebitNormal ? (openingDebit - openingCredit) : (openingCredit - openingDebit);
  const openingBalance = running;

  const lines = rows.map((r: any) => {
    const dr = Number(r.debit), cr = Number(r.credit);
    running += isDebitNormal ? (dr - cr) : (cr - dr);
    return { ...r, debit: dr, credit: cr, runningBalance: running };
  });

  return c.json({
    data: {
      account: { id: acct.id, code: acct.code, name: acct.name, type: acct.type, normalBalance: acct.normalBalance },
      range: { from: from ?? null, to: to ?? null },
      openingBalance,
      lines,
      closingBalance: running
    }
  });
});

// ---------- Balance Sheet ----------
accountingRoutes.get('/reports/balance-sheet', requirePermission('accounting.view'), async (c) => {
  const auth = c.get('auth');
  const db: any = c.get('db');
  const to = c.req.query('to');

  const conditions: any[] = [eq(journalEntries.hotelId, auth.hotelId)];
  if (to) conditions.push(lte(journalEntries.entryDate, new Date(to)));

  const accountRows: any[] = await db.select().from(accounts)
    .where(eq(accounts.hotelId, auth.hotelId)).orderBy(asc(accounts.code));

  const balRows: any[] = await db.select({
    accountId: journalLines.accountId,
    debit: sql<string>`coalesce(sum(${journalLines.debit}), 0)`,
    credit: sql<string>`coalesce(sum(${journalLines.credit}), 0)`
  }).from(journalLines)
    .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
    .where(and(...conditions))
    .groupBy(journalLines.accountId);

  const balMap = new Map<string, { debit: number; credit: number }>(
    balRows.map((r: any) => [r.accountId, { debit: Number(r.debit), credit: Number(r.credit) }])
  );

  const assets: any[] = [], liabilities: any[] = [], equity: any[] = [];
  let totalAssets = 0, totalLiabilities = 0, totalEquity = 0, totalRevenue = 0, totalExpenses = 0;

  for (const a of accountRows) {
    const b = balMap.get(a.id) ?? { debit: 0, credit: 0 };
    if (a.type === 'asset') {
      const amt = b.debit - b.credit;
      if (Math.abs(amt) > 0.009) assets.push({ code: a.code, name: a.name, amount: amt });
      totalAssets += amt;
    } else if (a.type === 'liability') {
      const amt = b.credit - b.debit;
      if (Math.abs(amt) > 0.009) liabilities.push({ code: a.code, name: a.name, amount: amt });
      totalLiabilities += amt;
    } else if (a.type === 'equity') {
      const amt = b.credit - b.debit;
      if (Math.abs(amt) > 0.009) equity.push({ code: a.code, name: a.name, amount: amt });
      totalEquity += amt;
    } else if (a.type === 'revenue') {
      totalRevenue += b.credit - b.debit;
    } else if (a.type === 'expense') {
      totalExpenses += b.debit - b.credit;
    }
  }

  const netIncome = totalRevenue - totalExpenses;
  const totalEquityWithEarnings = totalEquity + netIncome;
  const diff = Math.round((totalAssets - (totalLiabilities + totalEquityWithEarnings)) * 100) / 100;

  return c.json({
    data: {
      asOf: to ?? new Date().toISOString(),
      assets: { lines: assets, total: totalAssets },
      liabilities: { lines: liabilities, total: totalLiabilities },
      equity: { lines: equity, retainedEarnings: netIncome, total: totalEquityWithEarnings },
      totals: {
        assets: totalAssets,
        liabilitiesAndEquity: totalLiabilities + totalEquityWithEarnings,
        difference: diff,
        balanced: Math.abs(diff) < 0.01
      }
    }
  });
});

// ---------- Cash Flow (operating / financing / internal transfers) ----------
const CASH_CODES = new Set(['1000', '1005', '1010', '1020', '1030']);
const FINANCING_CODES = new Set(['2200', '3000', '3100']);

accountingRoutes.get('/reports/cash-flow', requirePermission('accounting.view'), async (c) => {
  const auth = c.get('auth');
  const db: any = c.get('db');
  const from = c.req.query('from');
  const to = c.req.query('to');

  const accountRows: any[] = await db.select().from(accounts).where(eq(accounts.hotelId, auth.hotelId));
  const accById = new Map<string, any>(accountRows.map((a: any) => [a.id, a]));
  const cashIds = new Set<string>(
    accountRows.filter((a: any) => CASH_CODES.has(a.code)).map((a: any) => a.id)
  );

  const conditions: any[] = [eq(journalEntries.hotelId, auth.hotelId)];
  if (from) conditions.push(gte(journalEntries.entryDate, new Date(from)));
  if (to) conditions.push(lte(journalEntries.entryDate, new Date(to)));

  const empty = {
    range: { from: from ?? null, to: to ?? null },
    opening: 0, closing: 0,
    operating: { inflow: 0, outflow: 0, net: 0, lines: [] },
    financing: { inflow: 0, outflow: 0, net: 0, lines: [] },
    transfers: { inflow: 0, outflow: 0, net: 0, lines: [] }
  };

  const entryRows: any[] = await db.select().from(journalEntries)
    .where(and(...conditions)).orderBy(asc(journalEntries.entryDate));
  if (entryRows.length === 0) return c.json({ data: empty });

  const entryIds = entryRows.map((e: any) => e.id);
  const lineRows: any[] = await db.select().from(journalLines)
    .where(inArray(journalLines.journalEntryId, entryIds));

  const linesByEntry = new Map<string, any[]>();
  for (const l of lineRows) {
    const arr = linesByEntry.get(l.journalEntryId) ?? [];
    arr.push(l);
    linesByEntry.set(l.journalEntryId, arr);
  }

  let opening = 0;
  if (from) {
    const obRows: any[] = await db.select({
      debit: sql<string>`coalesce(sum(${journalLines.debit}), 0)`,
      credit: sql<string>`coalesce(sum(${journalLines.credit}), 0)`
    }).from(journalLines)
      .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
      .where(and(
        eq(journalEntries.hotelId, auth.hotelId),
        inArray(journalLines.accountId, Array.from(cashIds)),
        sql`${journalEntries.entryDate} < ${new Date(from)}`
      ));
    opening = Number(obRows[0]?.debit ?? 0) - Number(obRows[0]?.credit ?? 0);
  }

  const operating = { inflow: 0, outflow: 0, lines: [] as any[] };
  const financing = { inflow: 0, outflow: 0, lines: [] as any[] };
  const transfers = { inflow: 0, outflow: 0, lines: [] as any[] };

  for (const e of entryRows) {
    const ls = linesByEntry.get(e.id) ?? [];
    if (ls.length === 0) continue;
    const cashLines = ls.filter((l: any) => cashIds.has(l.accountId));
    if (cashLines.length === 0) continue;

    const netCash = cashLines.reduce((s: number, l: any) => s + Number(l.debit) - Number(l.credit), 0);
    if (Math.abs(netCash) < 0.009) continue;

    const counterLines = ls.filter((l: any) => !cashIds.has(l.accountId));
    const counterCodes = counterLines.map((l: any) => accById.get(l.accountId)?.code ?? '');
    const isFinancing = counterCodes.length > 0 && counterCodes.every((code: string) => FINANCING_CODES.has(code));
    const isInternalTransfer = counterLines.length === 0 && cashLines.length > 1;

    const bucket = isInternalTransfer ? transfers : isFinancing ? financing : operating;
    if (netCash > 0) bucket.inflow += netCash; else bucket.outflow += Math.abs(netCash);
    bucket.lines.push({ entryNumber: e.entryNumber, entryDate: e.entryDate, description: e.description, amount: netCash });
  }

  const opNet = operating.inflow - operating.outflow;
  const finNet = financing.inflow - financing.outflow;
  const trNet = transfers.inflow - transfers.outflow;
  const closing = opening + opNet + finNet + trNet;

  return c.json({
    data: {
      range: { from: from ?? null, to: to ?? null },
      opening,
      operating: { ...operating, net: opNet },
      financing: { ...financing, net: finNet },
      transfers: { ...transfers, net: trNet },
      closing
    }
  });
});