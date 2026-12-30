import { and, eq, sql } from 'drizzle-orm';
import { stockBalances, stockMovements } from '@hms/db';

export class BusinessError extends Error {}

export type MovementInput = {
  hotelId: string;
  productId: string;
  locationId: string;
  movementType: string;
  quantityChange: number;
  unitCost?: number;
  referenceType?: string | null;
  referenceId?: string | null;
  transferId?: string | null;
  reason?: string | null;
  notes?: string | null;
  performedByUserId?: string | null;
};

export async function applyStockMovement(tx: any, input: MovementInput) {
  const { hotelId, productId, locationId, movementType, quantityChange } = input;
  if (!Number.isFinite(quantityChange) || quantityChange === 0) {
    throw new BusinessError('Stock movement quantity must be non-zero');
  }

  const existing = await tx
    .select()
    .from(stockBalances)
    .where(
      and(
        eq(stockBalances.hotelId, hotelId),
        eq(stockBalances.productId, productId),
        eq(stockBalances.locationId, locationId)
      )
    )
    .for('update');

  let balance = existing[0];
  if (!balance) {
    const inserted = await tx
      .insert(stockBalances)
      .values({ hotelId, productId, locationId, quantity: '0', avgCost: '0' })
      .returning();
    balance = inserted[0]!;
  }

  const oldQty = Number(balance.quantity);
  const oldAvg = Number(balance.avgCost);
  const unitCostInput = input.unitCost !== undefined ? input.unitCost : oldAvg;

  const newQty = oldQty + quantityChange;
  if (newQty < -0.0001) {
    throw new BusinessError(`Insufficient stock (available ${oldQty}, requested ${Math.abs(quantityChange)})`);
  }

  let newAvg = oldAvg;
  let valueChange = 0;

  if (quantityChange > 0) {
    valueChange = quantityChange * unitCostInput;
    const totalValue = oldQty * oldAvg + valueChange;
    newAvg = newQty > 0 ? totalValue / newQty : unitCostInput;
  } else {
    valueChange = quantityChange * oldAvg;
  }

  await tx
    .update(stockBalances)
    .set({
      quantity: newQty.toFixed(3),
      avgCost: newAvg.toFixed(2),
      updatedAt: new Date()
    })
    .where(
      and(
        eq(stockBalances.hotelId, hotelId),
        eq(stockBalances.productId, productId),
        eq(stockBalances.locationId, locationId)
      )
    );

  const movementRows = await tx
    .insert(stockMovements)
    .values({
      hotelId,
      productId,
      locationId,
      movementType,
      quantityChange: quantityChange.toFixed(3),
      unitCost: unitCostInput.toFixed(2),
      valueChange: valueChange.toFixed(2),
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      transferId: input.transferId ?? null,
      reason: input.reason ?? null,
      notes: input.notes ?? null,
      performedByUserId: input.performedByUserId ?? null
    })
    .returning();

  return movementRows[0];
}

export async function nextDocumentNumber(
  tx: any,
  table: any,
  column: any,
  hotelId: string,
  prefix: string
): Promise<string> {
  const rows = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(table)
    .where(eq(table.hotelId, hotelId));
  let n = (rows[0]?.count ?? 0) + 1;
  for (let attempt = 0; attempt < 100; attempt++) {
    const candidate = `${prefix}-${String(n).padStart(4, '0')}`;
    const existing = await tx
      .select({ id: table.id })
      .from(table)
      .where(and(eq(table.hotelId, hotelId), eq(column, candidate)))
      .limit(1);
    if (!existing[0]) return candidate;
    n++;
  }
  return `${prefix}-${Date.now()}`;
}