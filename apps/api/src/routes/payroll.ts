import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  departments, employees, payrollItemLines, payrollItems, payrollRuns
} from '@hms/db';
import { postJournalEntry } from '@hms/accounting';
import type { AppEnv } from '../types';
import { requireAuth, requirePermission } from '../middleware/auth';
import { writeAudit } from '../lib/audit';
import { BusinessError, nextDocumentNumber } from '../lib/stock';

export const payrollRoutes = new Hono<AppEnv>();
payrollRoutes.use('*', requireAuth);

const runCreateSchema = z.object({
  periodLabel: z.string().trim().min(1).max(60),
  description: z.string().trim().max(300).nullable().optional()
});
const runUpdateSchema = z.object({
  periodLabel: z.string().trim().min(1).max(60).optional(),
  description: z.string().trim().max(300).nullable().optional()
});
const lineSchema = z.object({
  lineType: z.enum(['allowance', 'deduction']),
  description: z.string().trim().min(1).max(200),
  amount: z.number().nonnegative()
});
const itemCreateSchema = z.object({
  employeeId: z.string().uuid(),
  baseSalary: z.number().nonnegative(),
  paymentMethod: z.enum(['bank', 'cash_office']).default('bank'),
  notes: z.string().trim().max(500).nullable().optional(),
  lines: z.array(lineSchema).optional()
});
const itemUpdateSchema = z.object({
  baseSalary: z.number().nonnegative().optional(),
  paymentMethod: z.enum(['bank', 'cash_office']).optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  lines: z.array(lineSchema).optional()
});

async function recalcRunTotals(tx: any, hotelId: string, runId: string) {
  const rows = (await tx.select({
    baseSum: sql<string>`coalesce(sum(${payrollItems.baseSalary}), 0)`,
    allowSum: sql<string>`coalesce(sum(${payrollItems.allowancesTotal}), 0)`,
    dedSum: sql<string>`coalesce(sum(${payrollItems.deductionsTotal}), 0)`,
    netSum: sql<string>`coalesce(sum(${payrollItems.netPay}), 0)`
  }).from(payrollItems).where(eq(payrollItems.payrollRunId, runId))) as any[];
  const b = Number(rows[0]?.baseSum ?? 0);
  const a = Number(rows[0]?.allowSum ?? 0);
  const d = Number(rows[0]?.dedSum ?? 0);
  const n = Number(rows[0]?.netSum ?? 0);
  await tx.update(payrollRuns).set({
    baseTotal: b.toFixed(2),
    allowancesTotal: a.toFixed(2),
    deductionsTotal: d.toFixed(2),
    netTotal: n.toFixed(2),
    updatedAt: new Date()
  }).where(and(eq(payrollRuns.id, runId), eq(payrollRuns.hotelId, hotelId)));
}

function computeItemTotals(baseSalary: number, lines: { lineType: string; amount: number }[] = []) {
  let allowances = 0; let deductions = 0;
  for (const l of lines) {
    if (l.lineType === 'allowance') allowances += l.amount;
    else deductions += l.amount;
  }
  return { allowances, deductions, net: baseSalary + allowances - deductions };
}

payrollRoutes.get('/employees', requirePermission('payroll.view'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db');
  const rows = await db.select({
    id: employees.id, employeeNumber: employees.employeeNumber,
    firstName: employees.firstName, lastName: employees.lastName,
    position: employees.position, status: employees.status,
    departmentName: departments.name
  }).from(employees)
    .leftJoin(departments, eq(employees.departmentId, departments.id))
    .where(eq(employees.hotelId, auth.hotelId))
    .orderBy(asc(employees.lastName), asc(employees.firstName));
  return c.json({ data: rows });
});

payrollRoutes.get('/runs', requirePermission('payroll.view'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db');
  const rows = await db.select().from(payrollRuns)
    .where(eq(payrollRuns.hotelId, auth.hotelId))
    .orderBy(desc(payrollRuns.createdAt)).limit(100);
  const counts = await db.select({
    runId: payrollItems.payrollRunId,
    cnt: sql<number>`count(*)::int`
  }).from(payrollItems).groupBy(payrollItems.payrollRunId);
  const countMap = new Map((counts as any[]).map((r: any) => [r.runId, r.cnt]));
  return c.json({
    data: (rows as any[]).map((r: any) => ({
      ...r,
      baseTotal: Number(r.baseTotal),
      allowancesTotal: Number(r.allowancesTotal),
      deductionsTotal: Number(r.deductionsTotal),
      netTotal: Number(r.netTotal),
      itemCount: countMap.get(r.id) ?? 0
    }))
  });
});

payrollRoutes.get('/runs/:id', requirePermission('payroll.view'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id');
  const runRows = await db.select().from(payrollRuns)
    .where(and(eq(payrollRuns.id, id), eq(payrollRuns.hotelId, auth.hotelId))).limit(1);
  if (!runRows[0]) return c.json({ error: 'Payroll run not found' }, 404);

  const itemRows = await db.select({
    id: payrollItems.id, employeeId: payrollItems.employeeId,
    employeeNumber: employees.employeeNumber,
    firstName: employees.firstName, lastName: employees.lastName,
    position: employees.position,
    baseSalary: payrollItems.baseSalary,
    allowancesTotal: payrollItems.allowancesTotal,
    deductionsTotal: payrollItems.deductionsTotal,
    netPay: payrollItems.netPay,
    paymentMethod: payrollItems.paymentMethod,
    notes: payrollItems.notes
  }).from(payrollItems)
    .innerJoin(employees, eq(payrollItems.employeeId, employees.id))
    .where(eq(payrollItems.payrollRunId, id))
    .orderBy(asc(employees.lastName), asc(employees.firstName));

  const itemIds = (itemRows as any[]).map((i: any) => i.id);
  const lineRows = itemIds.length
    ? await db.select().from(payrollItemLines).where(inArray(payrollItemLines.itemId, itemIds))
    : [];
  const linesByItem = new Map<string, any[]>();
  for (const l of lineRows as any[]) {
    const arr = linesByItem.get(l.itemId) ?? [];
    arr.push({ id: l.id, lineType: l.lineType, description: l.description, amount: Number(l.amount) });
    linesByItem.set(l.itemId, arr);
  }

  return c.json({
    run: {
      ...runRows[0] as any,
      baseTotal: Number((runRows[0] as any).baseTotal),
      allowancesTotal: Number((runRows[0] as any).allowancesTotal),
      deductionsTotal: Number((runRows[0] as any).deductionsTotal),
      netTotal: Number((runRows[0] as any).netTotal)
    },
    items: (itemRows as any[]).map((i: any) => ({
      ...i,
      baseSalary: Number(i.baseSalary),
      allowancesTotal: Number(i.allowancesTotal),
      deductionsTotal: Number(i.deductionsTotal),
      netPay: Number(i.netPay),
      lines: linesByItem.get(i.id) ?? []
    }))
  });
});

payrollRoutes.post('/runs', requirePermission('payroll.manage'), zValidator('json', runCreateSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const body = c.req.valid('json');
  const ins = await db.transaction(async (tx) => {
    const runNumber = await nextDocumentNumber(tx, payrollRuns, payrollRuns.runNumber, auth.hotelId, 'PR');
    const result = await tx.insert(payrollRuns).values({
      hotelId: auth.hotelId, runNumber, periodLabel: body.periodLabel,
      description: body.description ?? null, createdByUserId: auth.userId
    }).returning();
    return result[0]!;
  });
  await writeAudit(c, {
    hotelId: auth.hotelId, userId: auth.userId,
    action: 'payroll.run.create', entityType: 'payroll_run',
    entityId: ins.id, after: { runNumber: ins.runNumber, periodLabel: body.periodLabel }
  });
  return c.json({ data: ins }, 201);
});

payrollRoutes.patch('/runs/:id', requirePermission('payroll.manage'), zValidator('json', runUpdateSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id'); const body = c.req.valid('json');
  const rows = await db.select().from(payrollRuns)
    .where(and(eq(payrollRuns.id, id), eq(payrollRuns.hotelId, auth.hotelId))).limit(1);
  if (!rows[0]) return c.json({ error: 'Payroll run not found' }, 404);
  if (rows[0].status !== 'draft') return c.json({ error: 'Only draft runs can be edited' }, 409);
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (body.periodLabel !== undefined) patch.periodLabel = body.periodLabel;
  if (body.description !== undefined) patch.description = body.description;
  await db.update(payrollRuns).set(patch as any).where(eq(payrollRuns.id, id));
  return c.json({ ok: true });
});

payrollRoutes.delete('/runs/:id', requirePermission('payroll.manage'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id');
  const rows = await db.select().from(payrollRuns)
    .where(and(eq(payrollRuns.id, id), eq(payrollRuns.hotelId, auth.hotelId))).limit(1);
  if (!rows[0]) return c.json({ error: 'Payroll run not found' }, 404);
  if (rows[0].status !== 'draft') return c.json({ error: 'Only draft runs can be deleted' }, 409);
  await db.delete(payrollRuns).where(eq(payrollRuns.id, id));
  await writeAudit(c, {
    hotelId: auth.hotelId, userId: auth.userId,
    action: 'payroll.run.delete', entityType: 'payroll_run', entityId: id
  });
  return c.json({ ok: true });
});

payrollRoutes.post('/runs/:id/items', requirePermission('payroll.manage'), zValidator('json', itemCreateSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id'); const body = c.req.valid('json');
  try {
    const result = await db.transaction(async (tx) => {
      const run = (await tx.select().from(payrollRuns)
        .where(and(eq(payrollRuns.id, id), eq(payrollRuns.hotelId, auth.hotelId))).limit(1))[0];
      if (!run) throw new BusinessError('Payroll run not found');
      if (run.status !== 'draft') throw new BusinessError('Only draft runs can be edited');
      const emp = (await tx.select().from(employees)
        .where(and(eq(employees.id, body.employeeId), eq(employees.hotelId, auth.hotelId))).limit(1))[0];
      if (!emp) throw new BusinessError('Employee not found');
      const dup = (await tx.select({ id: payrollItems.id }).from(payrollItems)
        .where(and(eq(payrollItems.payrollRunId, id), eq(payrollItems.employeeId, body.employeeId))).limit(1))[0];
      if (dup) throw new BusinessError('Employee already in this run');
      const lines = body.lines ?? [];
      const totals = computeItemTotals(body.baseSalary, lines);
      if (totals.net < 0) throw new BusinessError('Net pay cannot be negative');
      const ins = await tx.insert(payrollItems).values({
        payrollRunId: id, employeeId: body.employeeId,
        baseSalary: body.baseSalary.toFixed(2),
        allowancesTotal: totals.allowances.toFixed(2),
        deductionsTotal: totals.deductions.toFixed(2),
        netPay: totals.net.toFixed(2),
        paymentMethod: body.paymentMethod, notes: body.notes ?? null
      }).returning();
      const item = ins[0]!;
      if (lines.length) {
        await tx.insert(payrollItemLines).values(lines.map((l) => ({
          itemId: item.id, lineType: l.lineType, description: l.description, amount: l.amount.toFixed(2)
        })));
      }
      await recalcRunTotals(tx, auth.hotelId, id);
      return item;
    });
    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'payroll.item.create', entityType: 'payroll_item', entityId: result.id
    });
    return c.json({ data: result }, 201);
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

payrollRoutes.patch('/runs/:id/items/:itemId', requirePermission('payroll.manage'), zValidator('json', itemUpdateSchema), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id'); const itemId = c.req.param('itemId'); const body = c.req.valid('json');
  try {
    await db.transaction(async (tx) => {
      const run = (await tx.select().from(payrollRuns)
        .where(and(eq(payrollRuns.id, id), eq(payrollRuns.hotelId, auth.hotelId))).limit(1))[0];
      if (!run) throw new BusinessError('Payroll run not found');
      if (run.status !== 'draft') throw new BusinessError('Only draft runs can be edited');
      const item = (await tx.select().from(payrollItems)
        .where(and(eq(payrollItems.id, itemId), eq(payrollItems.payrollRunId, id))).limit(1))[0];
      if (!item) throw new BusinessError('Payroll item not found');
      const newBase = body.baseSalary !== undefined ? body.baseSalary : Number(item.baseSalary);
      let lines = body.lines;
      if (!lines) {
        const existing = await tx.select().from(payrollItemLines).where(eq(payrollItemLines.itemId, itemId));
        lines = (existing as any[]).map((l: any) => ({ lineType: l.lineType, description: l.description, amount: Number(l.amount) }));
      }
      const totals = computeItemTotals(newBase, lines);
      if (totals.net < 0) throw new BusinessError('Net pay cannot be negative');
      const patch: Record<string, unknown> = {
        baseSalary: newBase.toFixed(2),
        allowancesTotal: totals.allowances.toFixed(2),
        deductionsTotal: totals.deductions.toFixed(2),
        netPay: totals.net.toFixed(2)
      };
      if (body.paymentMethod !== undefined) patch.paymentMethod = body.paymentMethod;
      if (body.notes !== undefined) patch.notes = body.notes;
      await tx.update(payrollItems).set(patch as any).where(eq(payrollItems.id, itemId));
      if (body.lines) {
        await tx.delete(payrollItemLines).where(eq(payrollItemLines.itemId, itemId));
        if (body.lines.length) {
          await tx.insert(payrollItemLines).values(body.lines.map((l) => ({
            itemId, lineType: l.lineType, description: l.description, amount: l.amount.toFixed(2)
          })));
        }
      }
      await recalcRunTotals(tx, auth.hotelId, id);
    });
    return c.json({ ok: true });
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

payrollRoutes.delete('/runs/:id/items/:itemId', requirePermission('payroll.manage'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id'); const itemId = c.req.param('itemId');
  try {
    await db.transaction(async (tx) => {
      const run = (await tx.select().from(payrollRuns)
        .where(and(eq(payrollRuns.id, id), eq(payrollRuns.hotelId, auth.hotelId))).limit(1))[0];
      if (!run) throw new BusinessError('Payroll run not found');
      if (run.status !== 'draft') throw new BusinessError('Only draft runs can be edited');
      await tx.delete(payrollItems).where(and(eq(payrollItems.id, itemId), eq(payrollItems.payrollRunId, id)));
      await recalcRunTotals(tx, auth.hotelId, id);
    });
    return c.json({ ok: true });
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

payrollRoutes.post('/runs/:id/post', requirePermission('payroll.manage'), async (c) => {
  const auth = c.get('auth'); const db = c.get('db'); const id = c.req.param('id');
  try {
    const result = await db.transaction(async (tx) => {
      const run = (await tx.select().from(payrollRuns)
        .where(and(eq(payrollRuns.id, id), eq(payrollRuns.hotelId, auth.hotelId))).limit(1))[0];
      if (!run) throw new BusinessError('Payroll run not found');
      if (run.status !== 'draft') throw new BusinessError('Run already posted');

      const items = (await tx.select().from(payrollItems).where(eq(payrollItems.payrollRunId, id))) as any[];
      if (items.length === 0) throw new BusinessError('Run has no items');
      for (const it of items) {
        if (Number(it.netPay) <= 0) throw new BusinessError('Every item must have positive net pay');
      }

      const bankTotal = items.filter((i) => i.paymentMethod === 'bank').reduce((s, i) => s + Number(i.netPay), 0);
      const cashTotal = items.filter((i) => i.paymentMethod === 'cash_office').reduce((s, i) => s + Number(i.netPay), 0);
      const totalNet = bankTotal + cashTotal;

      const jeLines: any[] = [{ accountCode: '5100', debit: totalNet, memo: `Payroll ${run.periodLabel}` }];
      if (bankTotal > 0) jeLines.push({ accountCode: '1030', credit: bankTotal, memo: `Payroll ${run.periodLabel} bank` });
      if (cashTotal > 0) jeLines.push({ accountCode: '1005', credit: cashTotal, memo: `Payroll ${run.periodLabel} office cash` });

      const entry = await postJournalEntry(tx, {
        hotelId: auth.hotelId,
        description: `Payroll ${run.periodLabel}`,
        referenceType: 'payroll_run', referenceId: run.id,
        postedByUserId: auth.userId, lines: jeLines
      });

      await tx.update(payrollRuns).set({
        status: 'posted', postedByUserId: auth.userId, postedAt: new Date(), updatedAt: new Date()
      }).where(eq(payrollRuns.id, id));

      return { entry, totalNet, bankTotal, cashTotal };
    });

    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'payroll.run.post', entityType: 'payroll_run', entityId: id,
      after: { totalNet: result.totalNet, entryNumber: (result.entry as any).entryNumber }
    });

    return c.json({ ok: true, data: result });
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});