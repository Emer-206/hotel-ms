import { Hono } from 'hono';
import { and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import {
  accounts, approvalRequests, cashHandovers, checkIns, checkOuts,
  eventBookings, journalEntries, journalLines, orderItems, orders,
  payments, payrollRuns, products, reservations, rooms,
  stockBalances, stockLocations, tillSessions, tillTransactions, users
} from '@hms/db';
import type { AppEnv } from '../types';
import { requireAuth, requirePermission } from '../middleware/auth';

export const reportsRoutes = new Hono<AppEnv>();
reportsRoutes.use('*', requireAuth);

function getRange(c: any, defaultDays = 30) {
  const fromParam = c.req.query('from');
  const toParam = c.req.query('to');
  const to = toParam ? new Date(toParam) : new Date();
  const from = fromParam ? new Date(fromParam) : new Date(to.getTime() - defaultDays * 86400000);
  return { from, to };
}

reportsRoutes.get('/dashboard', requirePermission('dashboard.view'), async (c) => {
  const auth = c.get('auth');
  const db: any = c.get('db');
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const [
    todayOrdersRows, todayPayRows, openOrdersRows, servedUnpaidRows,
    roomsRows, activeResRows, bookedResRows, lowStockRows,
    pendingApprovalsRows, pendingHandoversRows, openTillRows, upcomingEventsRows
  ] = await Promise.all([
    db.select({ count: sql<number>`count(*)::int`, revenue: sql<string>`coalesce(sum(${orders.total}), 0)` })
      .from(orders).where(and(eq(orders.hotelId, auth.hotelId), inArray(orders.status, ['served', 'paid']), gte(orders.servedAt, startOfDay))),
    db.select({ method: payments.method, amount: sql<string>`coalesce(sum(${payments.amount}), 0)` })
      .from(payments).where(and(eq(payments.hotelId, auth.hotelId), eq(payments.status, 'confirmed'), gte(payments.paidAt, startOfDay))).groupBy(payments.method),
    db.select({ count: sql<number>`count(*)::int` }).from(orders)
      .where(and(eq(orders.hotelId, auth.hotelId), inArray(orders.status, ['open', 'sent_to_kitchen', 'preparing', 'ready']))),
    db.select({ count: sql<number>`count(*)::int`, balance: sql<string>`coalesce(sum(${orders.balanceDue}), 0)` })
      .from(orders).where(and(eq(orders.hotelId, auth.hotelId), eq(orders.status, 'served'), sql`${orders.balanceDue} > 0`)),
    db.select({ status: rooms.status, count: sql<number>`count(*)::int` }).from(rooms)
      .where(and(eq(rooms.hotelId, auth.hotelId), eq(rooms.isActive, true))).groupBy(rooms.status),
    db.select({ count: sql<number>`count(*)::int` }).from(reservations)
      .where(and(eq(reservations.hotelId, auth.hotelId), eq(reservations.status, 'checked_in'))),
    db.select({ count: sql<number>`count(*)::int` }).from(reservations)
      .where(and(eq(reservations.hotelId, auth.hotelId), eq(reservations.status, 'booked'))),
    db.select({ count: sql<number>`count(*)::int` }).from(stockBalances)
      .innerJoin(products, eq(stockBalances.productId, products.id))
      .where(and(eq(stockBalances.hotelId, auth.hotelId), sql`${stockBalances.quantity} <= ${products.minStockLevel} and ${products.minStockLevel} > 0`)),
    db.select({ count: sql<number>`count(*)::int` }).from(approvalRequests)
      .where(and(eq(approvalRequests.hotelId, auth.hotelId), eq(approvalRequests.status, 'pending'))),
    db.select({ count: sql<number>`count(*)::int` }).from(cashHandovers)
      .where(and(eq(cashHandovers.hotelId, auth.hotelId), eq(cashHandovers.status, 'pending'))),
    db.select({ count: sql<number>`count(*)::int` }).from(tillSessions)
      .where(and(eq(tillSessions.hotelId, auth.hotelId), eq(tillSessions.status, 'open'))),
    db.select({ count: sql<number>`count(*)::int`, quoted: sql<string>`coalesce(sum(${eventBookings.quotedAmount}), 0)` })
      .from(eventBookings).where(and(eq(eventBookings.hotelId, auth.hotelId), eq(eventBookings.status, 'booked'), gte(eventBookings.eventDate, now)))
  ]);

  const roomCounts: Record<string, number> = {};
  for (const r of roomsRows as any[]) roomCounts[r.status] = Number(r.count);
  const todayPaymentsTotal = (todayPayRows as any[]).reduce((s: number, r: any) => s + Number(r.amount), 0);

  return c.json({
    data: {
      today: {
        ordersServed: Number(todayOrdersRows[0]?.count ?? 0),
        orderRevenue: Number(todayOrdersRows[0]?.revenue ?? 0),
        paymentsTotal: todayPaymentsTotal,
        paymentsByMethod: (todayPayRows as any[]).map((r: any) => ({ method: r.method, amount: Number(r.amount) }))
      },
      operations: {
        openOrders: Number(openOrdersRows[0]?.count ?? 0),
        servedUnpaid: { count: Number(servedUnpaidRows[0]?.count ?? 0), balance: Number(servedUnpaidRows[0]?.balance ?? 0) },
        rooms: roomCounts,
        activeReservations: Number(activeResRows[0]?.count ?? 0),
        bookedReservations: Number(bookedResRows[0]?.count ?? 0),
        openTillSessions: Number(openTillRows[0]?.count ?? 0),
        upcomingEvents: { count: Number(upcomingEventsRows[0]?.count ?? 0), quoted: Number(upcomingEventsRows[0]?.quoted ?? 0) }
      },
      alerts: {
        lowStockCount: Number(lowStockRows[0]?.count ?? 0),
        pendingApprovals: Number(pendingApprovalsRows[0]?.count ?? 0),
        pendingHandovers: Number(pendingHandoversRows[0]?.count ?? 0)
      }
    }
  });
});

reportsRoutes.get('/sales', requirePermission('reports.view'), async (c) => {
  const auth = c.get('auth');
  const db: any = c.get('db');
  const { from, to } = getRange(c);

  const orderRows = await db.select().from(orders).where(and(
    eq(orders.hotelId, auth.hotelId),
    inArray(orders.status, ['served', 'paid']),
    gte(orders.servedAt, from),
    lte(orders.servedAt, to)
  ));

  let totalRevenue = 0, totalCogs = 0, totalPaid = 0, totalBalance = 0;
  const byDayMap = new Map<string, any>();
  const byTypeMap = new Map<string, any>();

  for (const o of orderRows as any[]) {
    const rev = Number(o.total), cogs = Number(o.cogsAmount), paid = Number(o.paidAmount), bal = Number(o.balanceDue);
    totalRevenue += rev; totalCogs += cogs; totalPaid += paid; totalBalance += bal;
    const dateKey = (o.servedAt ? new Date(o.servedAt) : new Date(o.createdAt)).toISOString().slice(0, 10);
    const d = byDayMap.get(dateKey) ?? { date: dateKey, orders: 0, revenue: 0, cogs: 0, paid: 0 };
    d.orders += 1; d.revenue += rev; d.cogs += cogs; d.paid += paid;
    byDayMap.set(dateKey, d);
    const t = byTypeMap.get(o.orderType) ?? { orderType: o.orderType, orders: 0, revenue: 0 };
    t.orders += 1; t.revenue += rev;
    byTypeMap.set(o.orderType, t);
  }

  const payRows = await db.select({
    method: payments.method, count: sql<number>`count(*)::int`, amount: sql<string>`coalesce(sum(${payments.amount}), 0)`
  }).from(payments).where(and(
    eq(payments.hotelId, auth.hotelId), eq(payments.status, 'confirmed'), gte(payments.paidAt, from), lte(payments.paidAt, to)
  )).groupBy(payments.method);

  const orderIds = (orderRows as any[]).map((o: any) => o.id);
  const topItems = orderIds.length
    ? await db.select({
        name: orderItems.nameSnapshot,
        qty: sql<string>`coalesce(sum(${orderItems.quantity}), 0)`,
        revenue: sql<string>`coalesce(sum(${orderItems.lineTotal}), 0)`
      }).from(orderItems).where(inArray(orderItems.orderId, orderIds))
        .groupBy(orderItems.nameSnapshot).orderBy(desc(sql`sum(${orderItems.lineTotal})`)).limit(10)
    : [];

  return c.json({
    data: {
      range: { from: from.toISOString(), to: to.toISOString() },
      summary: {
        orders: (orderRows as any[]).length, revenue: totalRevenue, cogs: totalCogs,
        grossProfit: totalRevenue - totalCogs, paid: totalPaid, balanceDue: totalBalance,
        avgTicket: (orderRows as any[]).length ? totalRevenue / (orderRows as any[]).length : 0
      },
      byDay: Array.from(byDayMap.values()).sort((a: any, b: any) => a.date.localeCompare(b.date)),
      byOrderType: Array.from(byTypeMap.values()),
      paymentsByMethod: (payRows as any[]).map((r: any) => ({ method: r.method, count: Number(r.count), amount: Number(r.amount) })),
      topItems: (topItems as any[]).map((i: any) => ({ name: i.name, qty: Number(i.qty), revenue: Number(i.revenue) }))
    }
  });
});

reportsRoutes.get('/financial', requirePermission('reports.financial'), async (c) => {
  const auth = c.get('auth');
  const db: any = c.get('db');
  const { from, to } = getRange(c);

  const accountRows = await db.select().from(accounts)
    .where(eq(accounts.hotelId, auth.hotelId)).orderBy(asc(accounts.code));

  const lineRows = await db.select({
    accountId: journalLines.accountId,
    debit: sql<string>`coalesce(sum(${journalLines.debit}), 0)`,
    credit: sql<string>`coalesce(sum(${journalLines.credit}), 0)`
  }).from(journalLines)
    .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
    .where(and(eq(journalEntries.hotelId, auth.hotelId), gte(journalEntries.entryDate, from), lte(journalEntries.entryDate, to)))
    .groupBy(journalLines.accountId);

  const balMap = new Map<string, { debit: number; credit: number }>(
    (lineRows as any[]).map((r: any) => [r.accountId, { debit: Number(r.debit), credit: Number(r.credit) }])
  );

  const trial: any[] = [], revenueLines: any[] = [], expenseLines: any[] = [];
  let totalDebit = 0, totalCredit = 0, totalRevenue = 0, totalExpenses = 0;

  for (const a of accountRows as any[]) {
    const b = balMap.get(a.id) ?? { debit: 0, credit: 0 };
    totalDebit += b.debit; totalCredit += b.credit;
    trial.push({
      accountId: a.id, code: a.code, name: a.name, type: a.type, normalBalance: a.normalBalance,
      debit: b.debit, credit: b.credit, net: b.debit - b.credit
    });
    if (a.type === 'revenue') {
      const amt = b.credit - b.debit;
      totalRevenue += amt;
      if (Math.abs(amt) > 0.009) revenueLines.push({ code: a.code, name: a.name, amount: amt });
    } else if (a.type === 'expense') {
      const amt = b.debit - b.credit;
      totalExpenses += amt;
      if (Math.abs(amt) > 0.009) expenseLines.push({ code: a.code, name: a.name, amount: amt });
    }
  }

  return c.json({
    data: {
      range: { from: from.toISOString(), to: to.toISOString() },
      incomeStatement: {
        revenue: revenueLines, totalRevenue,
        expenses: expenseLines, totalExpenses,
        netProfit: totalRevenue - totalExpenses
      },
      trialBalance: {
        accounts: trial.filter((t) => Math.abs(t.debit) > 0.009 || Math.abs(t.credit) > 0.009),
        totals: { debit: totalDebit, credit: totalCredit, difference: Math.round((totalDebit - totalCredit) * 100) / 100 }
      }
    }
  });
});

reportsRoutes.get('/stock', requirePermission('reports.view'), async (c) => {
  const auth = c.get('auth');
  const db: any = c.get('db');
  const balRows = await db.select({
    locationId: stockBalances.locationId, locationName: stockLocations.name,
    productName: products.name, sku: products.sku,
    quantity: stockBalances.quantity, avgCost: stockBalances.avgCost,
    minStockLevel: products.minStockLevel
  }).from(stockBalances)
    .innerJoin(products, eq(stockBalances.productId, products.id))
    .innerJoin(stockLocations, eq(stockBalances.locationId, stockLocations.id))
    .where(eq(stockBalances.hotelId, auth.hotelId));

  let totalValue = 0;
  const byLocation = new Map<string, any>();
  const lowStock: any[] = [], topValue: any[] = [];

  for (const r of balRows as any[]) {
    const qty = Number(r.quantity), avg = Number(r.avgCost), val = qty * avg;
    totalValue += val;
    const loc = byLocation.get(r.locationId) ?? { locationId: r.locationId, locationName: r.locationName, qty: 0, value: 0, products: 0 };
    loc.qty += qty; loc.value += val; loc.products += 1;
    byLocation.set(r.locationId, loc);
    const min = Number(r.minStockLevel);
    if (min > 0 && qty <= min) lowStock.push({ productName: r.productName, sku: r.sku, locationName: r.locationName, quantity: qty, minStockLevel: min });
    topValue.push({ productName: r.productName, sku: r.sku, locationName: r.locationName, quantity: qty, value: val });
  }

  return c.json({
    data: {
      totalValue,
      byLocation: Array.from(byLocation.values()),
      lowStock,
      topValueProducts: topValue.sort((a, b) => b.value - a.value).slice(0, 10)
    }
  });
});

reportsRoutes.get('/till', requirePermission('reports.view'), async (c) => {
  const auth = c.get('auth');
  const db: any = c.get('db');
  const { from, to } = getRange(c);

  const sessionRows = await db.select({
    id: tillSessions.id, tillNumber: tillSessions.tillNumber,
    cashierEmail: users.email, status: tillSessions.status,
    openingFloat: tillSessions.openingFloat, expectedClosing: tillSessions.expectedClosing,
    countedClosing: tillSessions.countedClosing, variance: tillSessions.variance,
    openedAt: tillSessions.openedAt, closedAt: tillSessions.closedAt
  }).from(tillSessions)
    .leftJoin(users, eq(tillSessions.cashierUserId, users.id))
    .where(and(eq(tillSessions.hotelId, auth.hotelId), gte(tillSessions.openedAt, from), lte(tillSessions.openedAt, to)))
    .orderBy(desc(tillSessions.openedAt));

  const txRows = await db.select({
    transactionType: tillTransactions.transactionType,
    direction: tillTransactions.direction,
    count: sql<number>`count(*)::int`,
    amount: sql<string>`coalesce(sum(${tillTransactions.amount}), 0)`
  }).from(tillTransactions)
    .innerJoin(tillSessions, eq(tillTransactions.tillSessionId, tillSessions.id))
    .where(and(eq(tillTransactions.hotelId, auth.hotelId), gte(tillTransactions.occurredAt, from), lte(tillTransactions.occurredAt, to)))
    .groupBy(tillTransactions.transactionType, tillTransactions.direction);

  const closed = (sessionRows as any[]).filter((s: any) => s.status === 'closed');
  const totalVariance = closed.reduce((s: number, r: any) => s + Number(r.variance ?? 0), 0);

  return c.json({
    data: {
      range: { from: from.toISOString(), to: to.toISOString() },
      sessions: (sessionRows as any[]).map((s: any) => ({
        ...s,
        openingFloat: Number(s.openingFloat),
        expectedClosing: s.expectedClosing != null ? Number(s.expectedClosing) : null,
        countedClosing: s.countedClosing != null ? Number(s.countedClosing) : null,
        variance: s.variance != null ? Number(s.variance) : null
      })),
      totals: { sessions: (sessionRows as any[]).length, closed: closed.length, totalVariance },
      transactionsByType: (txRows as any[]).map((r: any) => ({ type: r.transactionType, direction: r.direction, count: Number(r.count), amount: Number(r.amount) }))
    }
  });
});

reportsRoutes.get('/occupancy', requirePermission('reports.view'), async (c) => {
  const auth = c.get('auth');
  const db: any = c.get('db');
  const { from, to } = getRange(c);

  const roomRows = await db.select({ status: rooms.status, count: sql<number>`count(*)::int` })
    .from(rooms).where(and(eq(rooms.hotelId, auth.hotelId), eq(rooms.isActive, true))).groupBy(rooms.status);
  const roomCounts: Record<string, number> = {};
  for (const r of roomRows as any[]) roomCounts[r.status] = Number(r.count);

  const resRows = await db.select({
    status: reservations.status,
    count: sql<number>`count(*)::int`,
    roomTotal: sql<string>`coalesce(sum(${reservations.roomTotal}), 0)`,
    chargesTotal: sql<string>`coalesce(sum(${reservations.chargesTotal}), 0)`,
    balanceDue: sql<string>`coalesce(sum(${reservations.balanceDue}), 0)`
  }).from(reservations)
    .where(and(eq(reservations.hotelId, auth.hotelId), gte(reservations.checkInDate, from), lte(reservations.checkInDate, to)))
    .groupBy(reservations.status);

  const checkinCount = await db.select({ count: sql<number>`count(*)::int` }).from(checkIns)
    .where(and(eq(checkIns.hotelId, auth.hotelId), gte(checkIns.checkedInAt, from), lte(checkIns.checkedInAt, to)));
  const checkoutCount = await db.select({ count: sql<number>`count(*)::int` }).from(checkOuts)
    .where(and(eq(checkOuts.hotelId, auth.hotelId), gte(checkOuts.checkedOutAt, from), lte(checkOuts.checkedOutAt, to)));

  return c.json({
    data: {
      range: { from: from.toISOString(), to: to.toISOString() },
      roomCounts,
      reservationsByStatus: (resRows as any[]).map((r: any) => ({
        status: r.status, count: Number(r.count),
        roomTotal: Number(r.roomTotal), chargesTotal: Number(r.chargesTotal), balanceDue: Number(r.balanceDue)
      })),
      checkins: Number(checkinCount[0]?.count ?? 0),
      checkouts: Number(checkoutCount[0]?.count ?? 0)
    }
  });
});

reportsRoutes.get('/payroll', requirePermission('reports.view'), async (c) => {
  const auth = c.get('auth');
  const db: any = c.get('db');
  const { from, to } = getRange(c);

  const runs = await db.select().from(payrollRuns)
    .where(and(eq(payrollRuns.hotelId, auth.hotelId), gte(payrollRuns.createdAt, from), lte(payrollRuns.createdAt, to)))
    .orderBy(desc(payrollRuns.createdAt));

  const totals = (runs as any[]).reduce((acc: any, r: any) => {
    if (r.status === 'posted') {
      acc.postedCount += 1;
      acc.baseTotal += Number(r.baseTotal);
      acc.allowancesTotal += Number(r.allowancesTotal);
      acc.deductionsTotal += Number(r.deductionsTotal);
      acc.netTotal += Number(r.netTotal);
    }
    return acc;
  }, { postedCount: 0, baseTotal: 0, allowancesTotal: 0, deductionsTotal: 0, netTotal: 0 });

  return c.json({
    data: {
      range: { from: from.toISOString(), to: to.toISOString() },
      runs: (runs as any[]).map((r: any) => ({
        id: r.id, runNumber: r.runNumber, periodLabel: r.periodLabel, status: r.status,
        baseTotal: Number(r.baseTotal), allowancesTotal: Number(r.allowancesTotal),
        deductionsTotal: Number(r.deductionsTotal), netTotal: Number(r.netTotal),
        postedAt: r.postedAt, createdAt: r.createdAt
      })),
      totals
    }
  });
});

reportsRoutes.get('/events', requirePermission('reports.view'), async (c) => {
  const auth = c.get('auth');
  const db: any = c.get('db');
  const { from, to } = getRange(c);

  const rows = await db.select().from(eventBookings)
    .where(and(eq(eventBookings.hotelId, auth.hotelId), gte(eventBookings.eventDate, from), lte(eventBookings.eventDate, to)))
    .orderBy(desc(eventBookings.eventDate));

  const byStatus: Record<string, any> = {};
  const byType: Record<string, any> = {};
  for (const b of rows as any[]) {
    const st = byStatus[b.status] ?? { count: 0, quoted: 0, paid: 0, balance: 0, expenses: 0 };
    st.count += 1; st.quoted += Number(b.quotedAmount); st.paid += Number(b.paidTotal);
    st.balance += Number(b.balanceDue); st.expenses += Number(b.expensesTotal);
    byStatus[b.status] = st;
    const t = byType[b.eventType] ?? { count: 0, quoted: 0 };
    t.count += 1; t.quoted += Number(b.quotedAmount);
    byType[b.eventType] = t;
  }

  return c.json({
    data: {
      range: { from: from.toISOString(), to: to.toISOString() },
      totalBookings: (rows as any[]).length,
      byStatus, byType
    }
  });
});

reportsRoutes.get('/ar-ap', requirePermission('reports.financial'), async (c) => {
  const auth = c.get('auth');
  const db: any = c.get('db');

  const accRows = await db.select().from(accounts).where(and(
    eq(accounts.hotelId, auth.hotelId),
    inArray(accounts.code, ['1100', '2000', '2100', '1000', '1005', '1030'])
  ));
  const accMap = new Map<string, any>((accRows as any[]).map((a: any) => [a.code, a]));

  const lineRows = await db.select({
    accountId: journalLines.accountId,
    debit: sql<string>`coalesce(sum(${journalLines.debit}), 0)`,
    credit: sql<string>`coalesce(sum(${journalLines.credit}), 0)`
  }).from(journalLines)
    .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
    .where(eq(journalEntries.hotelId, auth.hotelId))
    .groupBy(journalLines.accountId);
  const balMap = new Map<string, { debit: number; credit: number }>(
    (lineRows as any[]).map((r: any) => [r.accountId, { debit: Number(r.debit), credit: Number(r.credit) }])
  );

  const ledgerBalances: Record<string, number> = {};
  for (const code of ['1100', '2000', '2100', '1000', '1005', '1030']) {
    const a = accMap.get(code);
    if (!a) { ledgerBalances[code] = 0; continue; }
    const b = balMap.get(a.id) ?? { debit: 0, credit: 0 };
    ledgerBalances[code] = a.type === 'liability' ? b.credit - b.debit : b.debit - b.credit;
  }

  const orderUnpaid = await db.select({ count: sql<number>`count(*)::int`, balance: sql<string>`coalesce(sum(${orders.balanceDue}), 0)` })
    .from(orders).where(and(eq(orders.hotelId, auth.hotelId), inArray(orders.status, ['served', 'paid']), sql`${orders.balanceDue} > 0`));
  const resUnpaid = await db.select({ count: sql<number>`count(*)::int`, balance: sql<string>`coalesce(sum(${reservations.balanceDue}), 0)` })
    .from(reservations).where(and(eq(reservations.hotelId, auth.hotelId), inArray(reservations.status, ['checked_in', 'checked_out']), sql`${reservations.balanceDue} > 0`));
  const eventUnpaid = await db.select({ count: sql<number>`count(*)::int`, balance: sql<string>`coalesce(sum(${eventBookings.balanceDue}), 0)` })
    .from(eventBookings).where(and(eq(eventBookings.hotelId, auth.hotelId), inArray(eventBookings.status, ['booked', 'completed']), sql`${eventBookings.balanceDue} > 0`));

  return c.json({
    data: {
      ledgerBalances,
      operationalUnpaid: {
        orders: { count: Number(orderUnpaid[0]?.count ?? 0), balance: Number(orderUnpaid[0]?.balance ?? 0) },
        reservations: { count: Number(resUnpaid[0]?.count ?? 0), balance: Number(resUnpaid[0]?.balance ?? 0) },
        events: { count: Number(eventUnpaid[0]?.count ?? 0), balance: Number(eventUnpaid[0]?.balance ?? 0) }
      }
    }
  });
});