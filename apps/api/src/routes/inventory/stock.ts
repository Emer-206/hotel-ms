import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  products,
  stockAdjustmentItems,
  stockAdjustments,
  stockBalances,
  stockCountItems,
  stockCounts,
  stockLocations,
  stockMovements,
  stockReceiptItems,
  stockReceipts,
  stockTransferItems,
  stockTransfers,
  suppliers,
  units
} from '@hms/db';
import type { AppEnv } from '../../types';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { writeAudit } from '../../lib/audit';
import { applyStockMovement, BusinessError, nextDocumentNumber } from '../../lib/stock';
import { postJournalEntry } from '@hms/accounting';

export const stockRoutes = new Hono<AppEnv>();
stockRoutes.use('*', requireAuth);

// Balances
stockRoutes.get('/balances', requirePermission('inventory.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const locationId = c.req.query('locationId');
  const productId = c.req.query('productId');
  const lowOnly = c.req.query('lowStock') === 'true';

  const stockUnit = alias(units, 'stock_unit');
  const conditions = [eq(stockBalances.hotelId, auth.hotelId)];
  if (locationId) conditions.push(eq(stockBalances.locationId, locationId));
  if (productId) conditions.push(eq(stockBalances.productId, productId));

  const rows = await db
    .select({
      productId: stockBalances.productId,
      productName: products.name,
      sku: products.sku,
      stockUnitCode: stockUnit.code,
      stockUnitName: stockUnit.name,
      locationId: stockBalances.locationId,
      locationName: stockLocations.name,
      quantity: stockBalances.quantity,
      avgCost: stockBalances.avgCost,
      minStockLevel: products.minStockLevel,
      reorderLevel: products.reorderLevel,
      updatedAt: stockBalances.updatedAt
    })
    .from(stockBalances)
    .innerJoin(products, eq(stockBalances.productId, products.id))
    .innerJoin(stockLocations, eq(stockBalances.locationId, stockLocations.id))
    .leftJoin(stockUnit, eq(products.stockUnitId, stockUnit.id))
    .where(and(...conditions))
    .orderBy(products.name, stockLocations.name);

  const mapped = rows.map((r) => {
    const qty = Number(r.quantity);
    const avg = Number(r.avgCost);
    const min = Number(r.minStockLevel);
    const reorder = Number(r.reorderLevel);
    return {
      ...r,
      quantity: qty,
      avgCost: avg,
      value: qty * avg,
      minStockLevel: min,
      reorderLevel: reorder,
      isLowStock: qty <= min && min > 0,
      needsReorder: qty <= reorder && reorder > 0
    };
  });

  const filtered = lowOnly ? mapped.filter((m) => m.isLowStock || m.needsReorder || m.quantity <= 0) : mapped;
  const totalValue = filtered.reduce((sum, m) => sum + m.value, 0);
  return c.json({ data: filtered, summary: { totalValue } });
});

// Low stock
stockRoutes.get('/low-stock', requirePermission('inventory.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const stockUnit = alias(units, 'stock_unit');

  const productRows = await db
    .select({
      id: products.id,
      name: products.name,
      sku: products.sku,
      stockUnitCode: stockUnit.code,
      minStockLevel: products.minStockLevel,
      reorderLevel: products.reorderLevel
    })
    .from(products)
    .leftJoin(stockUnit, eq(products.stockUnitId, stockUnit.id))
    .where(and(eq(products.hotelId, auth.hotelId), eq(products.isActive, true)));

  const balanceRows = await db
    .select({
      productId: stockBalances.productId,
      total: sql<string>`coalesce(sum(${stockBalances.quantity}), 0)`
    })
    .from(stockBalances)
    .where(eq(stockBalances.hotelId, auth.hotelId))
    .groupBy(stockBalances.productId);

  const totals = new Map(balanceRows.map((r) => [r.productId, Number(r.total)]));

  const alerts = productRows
    .map((p) => {
      const total = totals.get(p.id) ?? 0;
      const min = Number(p.minStockLevel);
      const reorder = Number(p.reorderLevel);
      let status: 'out' | 'low' | 'reorder' | null = null;
      if (total <= 0 && (min > 0 || reorder > 0)) status = 'out';
      else if (min > 0 && total <= min) status = 'low';
      else if (reorder > 0 && total <= reorder) status = 'reorder';
      return status
        ? {
            ...p,
            totalStock: total,
            minStockLevel: min,
            reorderLevel: reorder,
            status
          }
        : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => {
      const rank = { out: 0, low: 1, reorder: 2 } as const;
      return rank[a.status] - rank[b.status];
    });

  return c.json({ data: alerts });
});

// Movements
stockRoutes.get('/movements', requirePermission('inventory.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const productId = c.req.query('productId');
  const locationId = c.req.query('locationId');
  const movementType = c.req.query('movementType');
  const from = c.req.query('from');
  const to = c.req.query('to');
  const limitParam = Number(c.req.query('limit') ?? '100');
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(1, Math.trunc(limitParam)), 500) : 100;

  const conditions = [eq(stockMovements.hotelId, auth.hotelId)];
  if (productId) conditions.push(eq(stockMovements.productId, productId));
  if (locationId) conditions.push(eq(stockMovements.locationId, locationId));
  if (movementType) conditions.push(eq(stockMovements.movementType, movementType));
  if (from) conditions.push(gte(stockMovements.occurredAt, new Date(from)));
  if (to) conditions.push(lte(stockMovements.occurredAt, new Date(to)));

  const rows = await db
    .select({
      id: stockMovements.id,
      productId: stockMovements.productId,
      productName: products.name,
      sku: products.sku,
      locationId: stockMovements.locationId,
      locationName: stockLocations.name,
      movementType: stockMovements.movementType,
      quantityChange: stockMovements.quantityChange,
      unitCost: stockMovements.unitCost,
      valueChange: stockMovements.valueChange,
      referenceType: stockMovements.referenceType,
      referenceId: stockMovements.referenceId,
      reason: stockMovements.reason,
      notes: stockMovements.notes,
      occurredAt: stockMovements.occurredAt
    })
    .from(stockMovements)
    .innerJoin(products, eq(stockMovements.productId, products.id))
    .innerJoin(stockLocations, eq(stockMovements.locationId, stockLocations.id))
    .where(and(...conditions))
    .orderBy(desc(stockMovements.occurredAt), desc(stockMovements.createdAt))
    .limit(limit);

  return c.json({
    data: rows.map((r) => ({
      ...r,
      quantityChange: Number(r.quantityChange),
      unitCost: Number(r.unitCost),
      valueChange: Number(r.valueChange)
    }))
  });
});

// Receipts
const receiptSchema = z.object({
  supplierId: z.string().uuid().nullable().optional(),
  locationId: z.string().uuid(),
  invoiceRef: z.string().trim().max(100).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  receivedAt: z.string().datetime().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().positive(),
        unitCost: z.number().nonnegative()
      })
    )
    .min(1)
});

stockRoutes.post('/receipts', requirePermission('inventory.receive'), zValidator('json', receiptSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');

  try {
    const result = await db.transaction(async (tx) => {
      const locRows = await tx
        .select()
        .from(stockLocations)
        .where(and(eq(stockLocations.id, body.locationId), eq(stockLocations.hotelId, auth.hotelId)))
        .limit(1);
      if (!locRows[0]) throw new BusinessError('Location not found');

      if (body.supplierId) {
        const supRows = await tx
          .select({ id: suppliers.id })
          .from(suppliers)
          .where(and(eq(suppliers.id, body.supplierId), eq(suppliers.hotelId, auth.hotelId)))
          .limit(1);
        if (!supRows[0]) throw new BusinessError('Supplier not found');
      }

      const productIds = Array.from(new Set(body.items.map((i) => i.productId)));
      const prodRows = await tx
        .select()
        .from(products)
        .where(and(eq(products.hotelId, auth.hotelId), inArray(products.id, productIds)));
      const prodMap = new Map<string, (typeof prodRows)[number]>(prodRows.map((p: any) => [p.id, p]));
      for (const item of body.items) {
        if (!prodMap.has(item.productId)) throw new BusinessError('Product not found');
      }

      const receiptNumber = await nextDocumentNumber(tx, stockReceipts, stockReceipts.receiptNumber, auth.hotelId, 'RCP');
      let totalCost = 0;
      const lines = body.items.map((item) => {
        const prod = prodMap.get(item.productId)!;
        const factor = Number(prod.purchaseToStockFactor) || 1;
        const stockQuantity = item.quantity * factor;
        const lineTotal = item.quantity * item.unitCost;
        totalCost += lineTotal;
        return {
          productId: item.productId,
          quantity: item.quantity,
          purchaseUnitId: prod.purchaseUnitId,
          conversionFactor: factor,
          stockQuantity,
          unitCost: item.unitCost,
          lineTotal
        };
      });

      const insertedReceipt = await tx
        .insert(stockReceipts)
        .values({
          hotelId: auth.hotelId,
          receiptNumber,
          supplierId: body.supplierId ?? null,
          locationId: body.locationId,
          receivedByUserId: auth.userId,
          receivedAt: body.receivedAt ? new Date(body.receivedAt) : new Date(),
          invoiceRef: body.invoiceRef ?? null,
          notes: body.notes ?? null,
          totalCost: totalCost.toFixed(2)
        })
        .returning();
      const receipt = insertedReceipt[0]!;

      await tx.insert(stockReceiptItems).values(
        lines.map((l) => ({
          receiptId: receipt.id,
          productId: l.productId,
          quantity: l.quantity.toFixed(3),
          purchaseUnitId: l.purchaseUnitId,
          conversionFactor: l.conversionFactor.toFixed(4),
          stockQuantity: l.stockQuantity.toFixed(3),
          unitCost: l.unitCost.toFixed(2),
          lineTotal: l.lineTotal.toFixed(2)
        }))
      );

      for (const l of lines) {
        const costPerStockUnit = l.conversionFactor > 0 ? l.unitCost / l.conversionFactor : 0;
        await applyStockMovement(tx, {
          hotelId: auth.hotelId,
          productId: l.productId,
          locationId: body.locationId,
          movementType: 'receipt',
          quantityChange: l.stockQuantity,
          unitCost: costPerStockUnit,
          referenceType: 'stock_receipt',
          referenceId: receipt.id,
          notes: body.invoiceRef ?? null,
          performedByUserId: auth.userId
        });
      }

      await postJournalEntry(tx, {
        hotelId: auth.hotelId,
        description: `Stock receipt ${receipt.receiptNumber}`,
        referenceType: 'stock_receipt',
        referenceId: receipt.id,
        postedByUserId: auth.userId,
        lines: [
          { accountCode: '1200', debit: totalCost, memo: `Receipt ${receipt.receiptNumber}` },
          { accountCode: body.supplierId ? '2000' : '1000', credit: totalCost, memo: `Receipt ${receipt.receiptNumber}` }
        ]
      });

      return receipt;
    });

    await writeAudit(c, {
      hotelId: auth.hotelId,
      userId: auth.userId,
      action: 'inventory.receipt.create',
      entityType: 'stock_receipt',
      entityId: result.id,
      after: { receiptNumber: result.receiptNumber, totalCost: result.totalCost }
    });

    return c.json({ data: result }, 201);
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

stockRoutes.get('/receipts', requirePermission('inventory.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const limitParam = Number(c.req.query('limit') ?? '50');
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(1, Math.trunc(limitParam)), 200) : 50;

  const rows = await db
    .select({
      id: stockReceipts.id,
      receiptNumber: stockReceipts.receiptNumber,
      locationId: stockReceipts.locationId,
      locationName: stockLocations.name,
      supplierName: suppliers.name,
      invoiceRef: stockReceipts.invoiceRef,
      totalCost: stockReceipts.totalCost,
      receivedAt: stockReceipts.receivedAt,
      createdAt: stockReceipts.createdAt
    })
    .from(stockReceipts)
    .innerJoin(stockLocations, eq(stockReceipts.locationId, stockLocations.id))
    .leftJoin(suppliers, eq(stockReceipts.supplierId, suppliers.id))
    .where(eq(stockReceipts.hotelId, auth.hotelId))
    .orderBy(desc(stockReceipts.createdAt))
    .limit(limit);

  return c.json({ data: rows.map((r) => ({ ...r, totalCost: Number(r.totalCost) })) });
});

stockRoutes.get('/receipts/:id', requirePermission('inventory.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const receiptRows = await db
    .select({
      id: stockReceipts.id,
      receiptNumber: stockReceipts.receiptNumber,
      locationName: stockLocations.name,
      supplierName: suppliers.name,
      invoiceRef: stockReceipts.invoiceRef,
      notes: stockReceipts.notes,
      totalCost: stockReceipts.totalCost,
      receivedAt: stockReceipts.receivedAt
    })
    .from(stockReceipts)
    .innerJoin(stockLocations, eq(stockReceipts.locationId, stockLocations.id))
    .leftJoin(suppliers, eq(stockReceipts.supplierId, suppliers.id))
    .where(and(eq(stockReceipts.id, id), eq(stockReceipts.hotelId, auth.hotelId)))
    .limit(1);
  if (!receiptRows[0]) return c.json({ error: 'Receipt not found' }, 404);

  const itemRows = await db
    .select({
      id: stockReceiptItems.id,
      productId: stockReceiptItems.productId,
      productName: products.name,
      sku: products.sku,
      quantity: stockReceiptItems.quantity,
      conversionFactor: stockReceiptItems.conversionFactor,
      stockQuantity: stockReceiptItems.stockQuantity,
      unitCost: stockReceiptItems.unitCost,
      lineTotal: stockReceiptItems.lineTotal,
      purchaseUnitCode: units.code
    })
    .from(stockReceiptItems)
    .innerJoin(products, eq(stockReceiptItems.productId, products.id))
    .leftJoin(units, eq(stockReceiptItems.purchaseUnitId, units.id))
    .where(eq(stockReceiptItems.receiptId, id));

  return c.json({
    receipt: { ...receiptRows[0], totalCost: Number(receiptRows[0].totalCost) },
    items: itemRows.map((i) => ({
      ...i,
      quantity: Number(i.quantity),
      conversionFactor: Number(i.conversionFactor),
      stockQuantity: Number(i.stockQuantity),
      unitCost: Number(i.unitCost),
      lineTotal: Number(i.lineTotal)
    }))
  });
});

// Transfers
const transferSchema = z.object({
  fromLocationId: z.string().uuid(),
  toLocationId: z.string().uuid(),
  notes: z.string().trim().max(500).nullable().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().positive()
      })
    )
    .min(1)
});

stockRoutes.post('/transfers', requirePermission('inventory.transfer'), zValidator('json', transferSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');

  if (body.fromLocationId === body.toLocationId) return c.json({ error: 'Source and destination locations must differ' }, 400);

  try {
    const result = await db.transaction(async (tx) => {
      const locRows = await tx
        .select()
        .from(stockLocations)
        .where(and(eq(stockLocations.hotelId, auth.hotelId), inArray(stockLocations.id, [body.fromLocationId, body.toLocationId])));
      const locMap = new Map(locRows.map((l: any) => [l.id, l]));
      if (!locMap.has(body.fromLocationId) || !locMap.has(body.toLocationId)) throw new BusinessError('Location not found');

      const productIds = Array.from(new Set(body.items.map((i) => i.productId)));
      const prodRows = await tx
        .select()
        .from(products)
        .where(and(eq(products.hotelId, auth.hotelId), inArray(products.id, productIds)));
      const prodMap = new Map<string, (typeof prodRows)[number]>(prodRows.map((p: any) => [p.id, p]));
      for (const item of body.items) {
        if (!prodMap.has(item.productId)) throw new BusinessError('Product not found');
      }

      const transferNumber = await nextDocumentNumber(tx, stockTransfers, stockTransfers.transferNumber, auth.hotelId, 'TRF');
      const insertedTransfer = await tx
        .insert(stockTransfers)
        .values({
          hotelId: auth.hotelId,
          transferNumber,
          fromLocationId: body.fromLocationId,
          toLocationId: body.toLocationId,
          status: 'completed',
          notes: body.notes ?? null,
          requestedByUserId: auth.userId,
          completedAt: new Date()
        })
        .returning();
      const transfer = insertedTransfer[0]!;

      for (const item of body.items) {
        const prod = prodMap.get(item.productId)!;
        const balRows = await tx
          .select()
          .from(stockBalances)
          .where(
            and(
              eq(stockBalances.hotelId, auth.hotelId),
              eq(stockBalances.productId, item.productId),
              eq(stockBalances.locationId, body.fromLocationId)
            )
          )
          .for('update');
        const balance = balRows[0];
        const available = balance ? Number(balance.quantity) : 0;
        if (available + 0.0001 < item.quantity) {
          throw new BusinessError(`Insufficient stock for ${prod.name} (available ${available})`);
        }
        const avgCost = balance ? Number(balance.avgCost) : 0;

        await tx.insert(stockTransferItems).values({
          transferId: transfer.id,
          productId: item.productId,
          quantity: item.quantity.toFixed(3),
          unitCost: avgCost.toFixed(2),
          lineValue: (item.quantity * avgCost).toFixed(2)
        });

        await applyStockMovement(tx, {
          hotelId: auth.hotelId,
          productId: item.productId,
          locationId: body.fromLocationId,
          movementType: 'transfer_out',
          quantityChange: -item.quantity,
          unitCost: avgCost,
          referenceType: 'stock_transfer',
          referenceId: transfer.id,
          transferId: transfer.id,
          performedByUserId: auth.userId
        });
        await applyStockMovement(tx, {
          hotelId: auth.hotelId,
          productId: item.productId,
          locationId: body.toLocationId,
          movementType: 'transfer_in',
          quantityChange: item.quantity,
          unitCost: avgCost,
          referenceType: 'stock_transfer',
          referenceId: transfer.id,
          transferId: transfer.id,
          performedByUserId: auth.userId
        });
      }

      return transfer;
    });

    await writeAudit(c, {
      hotelId: auth.hotelId,
      userId: auth.userId,
      action: 'inventory.transfer.create',
      entityType: 'stock_transfer',
      entityId: result.id,
      after: { transferNumber: result.transferNumber }
    });

    return c.json({ data: result }, 201);
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

stockRoutes.get('/transfers', requirePermission('inventory.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const fromLoc = alias(stockLocations, 'from_loc');
  const toLoc = alias(stockLocations, 'to_loc');
  const rows = await db
    .select({
      id: stockTransfers.id,
      transferNumber: stockTransfers.transferNumber,
      fromLocationName: fromLoc.name,
      toLocationName: toLoc.name,
      status: stockTransfers.status,
      notes: stockTransfers.notes,
      createdAt: stockTransfers.createdAt,
      completedAt: stockTransfers.completedAt
    })
    .from(stockTransfers)
    .innerJoin(fromLoc, eq(stockTransfers.fromLocationId, fromLoc.id))
    .innerJoin(toLoc, eq(stockTransfers.toLocationId, toLoc.id))
    .where(eq(stockTransfers.hotelId, auth.hotelId))
    .orderBy(desc(stockTransfers.createdAt))
    .limit(100);
  return c.json({ data: rows });
});

stockRoutes.get('/transfers/:id', requirePermission('inventory.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const fromLoc = alias(stockLocations, 'from_loc');
  const toLoc = alias(stockLocations, 'to_loc');
  const rows = await db
    .select({
      id: stockTransfers.id,
      transferNumber: stockTransfers.transferNumber,
      fromLocationName: fromLoc.name,
      toLocationName: toLoc.name,
      status: stockTransfers.status,
      notes: stockTransfers.notes,
      createdAt: stockTransfers.createdAt
    })
    .from(stockTransfers)
    .innerJoin(fromLoc, eq(stockTransfers.fromLocationId, fromLoc.id))
    .innerJoin(toLoc, eq(stockTransfers.toLocationId, toLoc.id))
    .where(and(eq(stockTransfers.id, id), eq(stockTransfers.hotelId, auth.hotelId)))
    .limit(1);
  if (!rows[0]) return c.json({ error: 'Transfer not found' }, 404);

  const itemRows = await db
    .select({
      id: stockTransferItems.id,
      productName: products.name,
      sku: products.sku,
      quantity: stockTransferItems.quantity,
      unitCost: stockTransferItems.unitCost,
      lineValue: stockTransferItems.lineValue
    })
    .from(stockTransferItems)
    .innerJoin(products, eq(stockTransferItems.productId, products.id))
    .where(eq(stockTransferItems.transferId, id));

  return c.json({
    transfer: rows[0],
    items: itemRows.map((i) => ({ ...i, quantity: Number(i.quantity), unitCost: Number(i.unitCost), lineValue: Number(i.lineValue) }))
  });
});

// Adjustments
const adjustmentSchema = z.object({
  locationId: z.string().uuid(),
  adjustmentType: z.enum(['wastage', 'breakage', 'expired', 'internal_use', 'adjustment_in', 'adjustment_out']),
  reason: z.string().trim().min(1).max(300),
  notes: z.string().trim().max(500).nullable().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().positive(),
        unitCost: z.number().nonnegative().optional()
      })
    )
    .min(1)
});

stockRoutes.post('/adjustments', zValidator('json', adjustmentSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');

  const isIn = body.adjustmentType === 'adjustment_in';
  const isManualAdjust = body.adjustmentType === 'adjustment_in' || body.adjustmentType === 'adjustment_out';
  if (isManualAdjust) {
    if (!auth.permissions.includes('inventory.adjust')) return c.json({ error: 'Forbidden' }, 403);
  } else {
    if (!auth.permissions.includes('inventory.adjust') && !auth.permissions.includes('inventory.issue')) {
      return c.json({ error: 'Forbidden' }, 403);
    }
  }

  try {
    const result = await db.transaction(async (tx) => {
      const locRows = await tx
        .select()
        .from(stockLocations)
        .where(and(eq(stockLocations.id, body.locationId), eq(stockLocations.hotelId, auth.hotelId)))
        .limit(1);
      if (!locRows[0]) throw new BusinessError('Location not found');

      const productIds = Array.from(new Set(body.items.map((i) => i.productId)));
      const prodRows = await tx
        .select()
        .from(products)
        .where(and(eq(products.hotelId, auth.hotelId), inArray(products.id, productIds)));
      const prodMap = new Map<string, (typeof prodRows)[number]>(prodRows.map((p: any) => [p.id, p]));
      for (const item of body.items) {
        if (!prodMap.has(item.productId)) throw new BusinessError('Product not found');
      }

      const adjustmentNumber = await nextDocumentNumber(tx, stockAdjustments, stockAdjustments.adjustmentNumber, auth.hotelId, 'ADJ');
      const insertedAdj = await tx
        .insert(stockAdjustments)
        .values({
          hotelId: auth.hotelId,
          adjustmentNumber,
          locationId: body.locationId,
          adjustmentType: body.adjustmentType,
          status: 'posted',
          reason: body.reason,
          notes: body.notes ?? null,
          requestedByUserId: auth.userId,
          approvedByUserId: auth.userId,
          approvedAt: new Date()
        })
        .returning();
      const adj = insertedAdj[0]!;
      let totalValue = 0;

      for (const item of body.items) {
        const prod = prodMap.get(item.productId)!;
        const balRows = await tx
          .select()
          .from(stockBalances)
          .where(
            and(
              eq(stockBalances.hotelId, auth.hotelId),
              eq(stockBalances.productId, item.productId),
              eq(stockBalances.locationId, body.locationId)
            )
          )
          .for('update');
        const balance = balRows[0];
        const avgCost = balance ? Number(balance.avgCost) : Number(prod.purchasePrice) || 0;
        const effectiveUnitCost = item.unitCost !== undefined ? item.unitCost : avgCost;
        const signedQty = isIn ? item.quantity : -item.quantity;
        totalValue += item.quantity * effectiveUnitCost;

        await tx.insert(stockAdjustmentItems).values({
          adjustmentId: adj.id,
          productId: item.productId,
          quantity: item.quantity.toFixed(3),
          unitCost: effectiveUnitCost.toFixed(2),
          lineValue: (item.quantity * effectiveUnitCost).toFixed(2),
          reason: body.reason
        });

        await applyStockMovement(tx, {
          hotelId: auth.hotelId,
          productId: item.productId,
          locationId: body.locationId,
          movementType: body.adjustmentType,
          quantityChange: signedQty,
          unitCost: effectiveUnitCost,
          referenceType: 'stock_adjustment',
          referenceId: adj.id,
          reason: body.reason,
          notes: body.notes ?? null,
          performedByUserId: auth.userId
        });
      }

      if (totalValue > 0) {
        await postJournalEntry(tx, {
          hotelId: auth.hotelId,
          description: `Stock adjustment ${adj.adjustmentNumber} (${body.adjustmentType})`,
          referenceType: 'stock_adjustment',
          referenceId: adj.id,
          postedByUserId: auth.userId,
          lines: isIn
            ? [{ accountCode: '1200', debit: totalValue, memo: body.reason }, { accountCode: '4040', credit: totalValue, memo: body.reason }]
            : [{ accountCode: '5170', debit: totalValue, memo: body.reason }, { accountCode: '1200', credit: totalValue, memo: body.reason }]
        });
      }

      return adj;
    });

    await writeAudit(c, {
      hotelId: auth.hotelId,
      userId: auth.userId,
      action: 'inventory.adjustment.create',
      entityType: 'stock_adjustment',
      entityId: result.id,
      after: { adjustmentNumber: result.adjustmentNumber, adjustmentType: result.adjustmentType }
    });

    return c.json({ data: result }, 201);
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

stockRoutes.get('/adjustments', requirePermission('inventory.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const rows = await db
    .select({
      id: stockAdjustments.id,
      adjustmentNumber: stockAdjustments.adjustmentNumber,
      locationName: stockLocations.name,
      adjustmentType: stockAdjustments.adjustmentType,
      status: stockAdjustments.status,
      reason: stockAdjustments.reason,
      notes: stockAdjustments.notes,
      createdAt: stockAdjustments.createdAt
    })
    .from(stockAdjustments)
    .innerJoin(stockLocations, eq(stockAdjustments.locationId, stockLocations.id))
    .where(eq(stockAdjustments.hotelId, auth.hotelId))
    .orderBy(desc(stockAdjustments.createdAt))
    .limit(100);
  return c.json({ data: rows });
});

stockRoutes.get('/adjustments/:id', requirePermission('inventory.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const rows = await db
    .select({
      id: stockAdjustments.id,
      adjustmentNumber: stockAdjustments.adjustmentNumber,
      locationName: stockLocations.name,
      adjustmentType: stockAdjustments.adjustmentType,
      status: stockAdjustments.status,
      reason: stockAdjustments.reason,
      notes: stockAdjustments.notes,
      createdAt: stockAdjustments.createdAt
    })
    .from(stockAdjustments)
    .innerJoin(stockLocations, eq(stockAdjustments.locationId, stockLocations.id))
    .where(and(eq(stockAdjustments.id, id), eq(stockAdjustments.hotelId, auth.hotelId)))
    .limit(1);
  if (!rows[0]) return c.json({ error: 'Adjustment not found' }, 404);

  const itemRows = await db
    .select({
      id: stockAdjustmentItems.id,
      productName: products.name,
      sku: products.sku,
      quantity: stockAdjustmentItems.quantity,
      unitCost: stockAdjustmentItems.unitCost,
      lineValue: stockAdjustmentItems.lineValue,
      reason: stockAdjustmentItems.reason
    })
    .from(stockAdjustmentItems)
    .innerJoin(products, eq(stockAdjustmentItems.productId, products.id))
    .where(eq(stockAdjustmentItems.adjustmentId, id));

  return c.json({
    adjustment: rows[0],
    items: itemRows.map((i) => ({ ...i, quantity: Number(i.quantity), unitCost: Number(i.unitCost), lineValue: Number(i.lineValue) }))
  });
});

// Stocktake
const countCreateSchema = z.object({
  locationId: z.string().uuid(),
  notes: z.string().trim().max(500).nullable().optional()
});

stockRoutes.post('/counts', requirePermission('inventory.count'), zValidator('json', countCreateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');

  try {
    const result = await db.transaction(async (tx) => {
      const locRows = await tx
        .select()
        .from(stockLocations)
        .where(and(eq(stockLocations.id, body.locationId), eq(stockLocations.hotelId, auth.hotelId)))
        .limit(1);
      if (!locRows[0]) throw new BusinessError('Location not found');

      const prodRows = await tx
        .select({ id: products.id, purchasePrice: products.purchasePrice })
        .from(products)
        .where(and(eq(products.hotelId, auth.hotelId), eq(products.isActive, true)));

      const balRows = await tx
        .select()
        .from(stockBalances)
        .where(and(eq(stockBalances.hotelId, auth.hotelId), eq(stockBalances.locationId, body.locationId)));
      const balMap = new Map(balRows.map((b: any) => [b.productId, b]));

      const countNumber = await nextDocumentNumber(tx, stockCounts, stockCounts.countNumber, auth.hotelId, 'CNT');
      const inserted = await tx
        .insert(stockCounts)
        .values({
          hotelId: auth.hotelId,
          countNumber,
          locationId: body.locationId,
          status: 'draft',
          notes: body.notes ?? null,
          countedByUserId: auth.userId
        })
        .returning();
      const count = inserted[0]!;

      if (prodRows.length > 0) {
        const items = prodRows.map((p: any) => {
          const bal = balMap.get(p.id);
          const sysQty = bal ? Number(bal.quantity) : 0;
          const unitCost = bal ? Number(bal.avgCost) : Number(p.purchasePrice) || 0;
          return {
            countId: count.id,
            productId: p.id,
            systemQuantity: sysQty.toFixed(3),
            countedQuantity: sysQty.toFixed(3),
            difference: '0.000',
            unitCost: unitCost.toFixed(2),
            adjustmentValue: '0.00'
          };
        });
        await tx.insert(stockCountItems).values(items);
      }

      return count;
    });

    await writeAudit(c, {
      hotelId: auth.hotelId,
      userId: auth.userId,
      action: 'inventory.count.create',
      entityType: 'stock_count',
      entityId: result.id,
      after: { countNumber: result.countNumber }
    });

    return c.json({ data: result }, 201);
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

stockRoutes.get('/counts', requirePermission('inventory.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const rows = await db
    .select({
      id: stockCounts.id,
      countNumber: stockCounts.countNumber,
      locationName: stockLocations.name,
      status: stockCounts.status,
      notes: stockCounts.notes,
      createdAt: stockCounts.createdAt,
      submittedAt: stockCounts.submittedAt,
      postedAt: stockCounts.postedAt
    })
    .from(stockCounts)
    .innerJoin(stockLocations, eq(stockCounts.locationId, stockLocations.id))
    .where(eq(stockCounts.hotelId, auth.hotelId))
    .orderBy(desc(stockCounts.createdAt))
    .limit(100);
  return c.json({ data: rows });
});

stockRoutes.get('/counts/:id', requirePermission('inventory.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const countRows = await db
    .select({
      id: stockCounts.id,
      countNumber: stockCounts.countNumber,
      locationId: stockCounts.locationId,
      locationName: stockLocations.name,
      status: stockCounts.status,
      notes: stockCounts.notes,
      createdAt: stockCounts.createdAt
    })
    .from(stockCounts)
    .innerJoin(stockLocations, eq(stockCounts.locationId, stockLocations.id))
    .where(and(eq(stockCounts.id, id), eq(stockCounts.hotelId, auth.hotelId)))
    .limit(1);
  if (!countRows[0]) return c.json({ error: 'Count not found' }, 404);

  const stockUnit = alias(units, 'stock_unit');
  const itemRows = await db
    .select({
      id: stockCountItems.id,
      productId: stockCountItems.productId,
      productName: products.name,
      sku: products.sku,
      stockUnitCode: stockUnit.code,
      systemQuantity: stockCountItems.systemQuantity,
      countedQuantity: stockCountItems.countedQuantity,
      difference: stockCountItems.difference,
      reason: stockCountItems.reason,
      unitCost: stockCountItems.unitCost,
      adjustmentValue: stockCountItems.adjustmentValue
    })
    .from(stockCountItems)
    .innerJoin(products, eq(stockCountItems.productId, products.id))
    .leftJoin(stockUnit, eq(products.stockUnitId, stockUnit.id))
    .where(eq(stockCountItems.countId, id))
    .orderBy(products.name);

  return c.json({
    count: countRows[0],
    items: itemRows.map((i) => ({
      ...i,
      systemQuantity: Number(i.systemQuantity),
      countedQuantity: Number(i.countedQuantity),
      difference: Number(i.difference),
      unitCost: Number(i.unitCost),
      adjustmentValue: Number(i.adjustmentValue)
    }))
  });
});

const countUpdateSchema = z.object({
  notes: z.string().trim().max(500).nullable().optional(),
  items: z
    .array(
      z.object({
        id: z.string().uuid(),
        countedQuantity: z.number().nonnegative(),
        reason: z.string().trim().max(300).nullable().optional()
      })
    )
    .optional()
});

stockRoutes.patch('/counts/:id', requirePermission('inventory.count'), zValidator('json', countUpdateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');

  const countRows = await db
    .select()
    .from(stockCounts)
    .where(and(eq(stockCounts.id, id), eq(stockCounts.hotelId, auth.hotelId)))
    .limit(1);
  if (!countRows[0]) return c.json({ error: 'Count not found' }, 404);
  if (countRows[0].status !== 'draft') return c.json({ error: 'Only draft counts can be edited' }, 409);

  await db.transaction(async (tx) => {
    if (body.notes !== undefined) {
      await tx.update(stockCounts).set({ notes: body.notes }).where(eq(stockCounts.id, id));
    }
    if (body.items) {
      for (const item of body.items) {
        const existingRows = await tx
          .select()
          .from(stockCountItems)
          .where(and(eq(stockCountItems.id, item.id), eq(stockCountItems.countId, id)))
          .limit(1);
        const existing = existingRows[0];
        if (!existing) continue;
        const sys = Number(existing.systemQuantity);
        const counted = item.countedQuantity;
        const diff = counted - sys;
        const unitCost = Number(existing.unitCost);
        await tx
          .update(stockCountItems)
          .set({
            countedQuantity: counted.toFixed(3),
            difference: diff.toFixed(3),
            reason: item.reason !== undefined ? item.reason : existing.reason,
            adjustmentValue: (diff * unitCost).toFixed(2)
          })
          .where(eq(stockCountItems.id, item.id));
      }
    }
  });

  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'inventory.count.update',
    entityType: 'stock_count',
    entityId: id
  });
  return c.json({ ok: true });
});

stockRoutes.post('/counts/:id/submit', requirePermission('inventory.count'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const countRows = await db
    .select()
    .from(stockCounts)
    .where(and(eq(stockCounts.id, id), eq(stockCounts.hotelId, auth.hotelId)))
    .limit(1);
  if (!countRows[0]) return c.json({ error: 'Count not found' }, 404);
  if (countRows[0].status !== 'draft') return c.json({ error: 'Only draft counts can be submitted' }, 409);

  await db
    .update(stockCounts)
    .set({ status: 'submitted', submittedAt: new Date() })
    .where(eq(stockCounts.id, id));

  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'inventory.count.submit',
    entityType: 'stock_count',
    entityId: id
  });
  return c.json({ ok: true });
});

stockRoutes.post('/counts/:id/post', requirePermission('inventory.adjust'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');

  try {
    await db.transaction(async (tx) => {
      const countRows = await tx
        .select()
        .from(stockCounts)
        .where(and(eq(stockCounts.id, id), eq(stockCounts.hotelId, auth.hotelId)))
        .limit(1);
      const count = countRows[0];
      if (!count) throw new BusinessError('Count not found');
      if (count.status !== 'submitted') throw new BusinessError('Count must be submitted before posting');

      const itemRows = await tx
        .select({
          id: stockCountItems.id,
          productId: stockCountItems.productId,
          productName: products.name,
          systemQuantity: stockCountItems.systemQuantity,
          countedQuantity: stockCountItems.countedQuantity,
          difference: stockCountItems.difference,
          reason: stockCountItems.reason,
          unitCost: stockCountItems.unitCost
        })
        .from(stockCountItems)
        .innerJoin(products, eq(stockCountItems.productId, products.id))
        .where(eq(stockCountItems.countId, id));

      const nonzero = itemRows.filter((i: any) => Number(i.difference) !== 0);
      for (const item of nonzero) {
        if (!item.reason || !item.reason.trim()) {
          throw new BusinessError(`Reason required for variance on ${item.productName}`);
        }
      }
      let netValue = 0;

      const adjNumber = await nextDocumentNumber(tx, stockAdjustments, stockAdjustments.adjustmentNumber, auth.hotelId, 'ADJ');
      const insertedAdj = await tx
        .insert(stockAdjustments)
        .values({
          hotelId: auth.hotelId,
          adjustmentNumber: adjNumber,
          locationId: count.locationId,
          adjustmentType: 'stocktake',
          status: 'posted',
          reason: `Stocktake ${count.countNumber}`,
          requestedByUserId: count.countedByUserId,
          approvedByUserId: auth.userId,
          approvedAt: new Date()
        })
        .returning();
      const adj = insertedAdj[0]!;

      for (const item of nonzero) {
        const diff = Number(item.difference);
        const unitCost = Number(item.unitCost);
        await tx.insert(stockAdjustmentItems).values({
          adjustmentId: adj.id,
          productId: item.productId,
          quantity: Math.abs(diff).toFixed(3),
          unitCost: unitCost.toFixed(2),
          lineValue: (Math.abs(diff) * unitCost).toFixed(2),
          reason: item.reason
        });
        await applyStockMovement(tx, {
          hotelId: auth.hotelId,
          productId: item.productId,
          locationId: count.locationId,
          movementType: 'stocktake_adjustment',
          quantityChange: diff,
          unitCost,
          referenceType: 'stock_count',
          referenceId: id,
          reason: item.reason ?? 'Stocktake variance',
          performedByUserId: auth.userId
        });
        netValue += diff * unitCost;
      }

      if (Math.abs(netValue) > 0.009) {
        const absVal = Math.abs(netValue);
        await postJournalEntry(tx, {
          hotelId: auth.hotelId,
          description: `Stocktake ${count.countNumber} variance`,
          referenceType: 'stock_count',
          referenceId: id,
          postedByUserId: auth.userId,
          lines: netValue < 0
            ? [{ accountCode: '5170', debit: absVal }, { accountCode: '1200', credit: absVal }]
            : [{ accountCode: '1200', debit: absVal }, { accountCode: '4040', credit: absVal }]
        });
      }

      await tx
        .update(stockCounts)
        .set({ status: 'posted', postedByUserId: auth.userId, postedAt: new Date() })
        .where(eq(stockCounts.id, id));
    });

    await writeAudit(c, {
      hotelId: auth.hotelId,
      userId: auth.userId,
      action: 'inventory.count.post',
      entityType: 'stock_count',
      entityId: id
    });
    return c.json({ ok: true });
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});