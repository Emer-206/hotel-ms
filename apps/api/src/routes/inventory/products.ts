import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, asc, eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  departments,
  productCategories,
  products,
  stockBalances,
  stockLocations,
  units
} from '@hms/db';
import type { AppEnv } from '../../types';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { writeAudit } from '../../lib/audit';

export const productRoutes = new Hono<AppEnv>();
productRoutes.use('*', requireAuth);

const productCreateSchema = z.object({
  sku: z.string().trim().min(1).max(60),
  barcode: z.string().trim().max(100).nullable().optional(),
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  departmentId: z.string().uuid().nullable().optional(),
  defaultLocationId: z.string().uuid().nullable().optional(),
  purchaseUnitId: z.string().uuid(),
  stockUnitId: z.string().uuid(),
  sellingUnitId: z.string().uuid().nullable().optional(),
  purchaseToStockFactor: z.number().positive(),
  purchasePrice: z.number().nonnegative(),
  sellingPrice: z.number().nonnegative(),
  minStockLevel: z.number().nonnegative(),
  reorderLevel: z.number().nonnegative(),
  isActive: z.boolean().optional(),
  isRecipeBased: z.boolean().optional()
});

const productUpdateSchema = productCreateSchema.partial();

async function validateProductRefs(
  db: any,
  hotelId: string,
  body: {
    categoryId?: string | null;
    departmentId?: string | null;
    defaultLocationId?: string | null;
    purchaseUnitId?: string;
    stockUnitId?: string;
    sellingUnitId?: string | null;
  }
): Promise<string | null> {
  if (body.categoryId) {
    const r = await db.select({ id: productCategories.id }).from(productCategories)
      .where(and(eq(productCategories.id, body.categoryId), eq(productCategories.hotelId, hotelId))).limit(1);
    if (!r[0]) return 'Category not found';
  }
  if (body.departmentId) {
    const r = await db.select({ id: departments.id }).from(departments)
      .where(and(eq(departments.id, body.departmentId), eq(departments.hotelId, hotelId))).limit(1);
    if (!r[0]) return 'Department not found';
  }
  if (body.defaultLocationId) {
    const r = await db.select({ id: stockLocations.id }).from(stockLocations)
      .where(and(eq(stockLocations.id, body.defaultLocationId), eq(stockLocations.hotelId, hotelId))).limit(1);
    if (!r[0]) return 'Location not found';
  }
  const unitChecks: [string, string | undefined | null][] = [
    ['Purchase unit', body.purchaseUnitId],
    ['Stock unit', body.stockUnitId],
    ['Selling unit', body.sellingUnitId]
  ];
  for (const [label, id] of unitChecks) {
    if (id) {
      const r = await db.select({ id: units.id }).from(units)
        .where(and(eq(units.id, id), eq(units.hotelId, hotelId))).limit(1);
      if (!r[0]) return `${label} not found`;
    }
  }
  return null;
}

productRoutes.get('/products', requirePermission('inventory.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const pu = alias(units, 'pu');
  const su = alias(units, 'su');

  const rows = await db
    .select({
      id: products.id,
      sku: products.sku,
      barcode: products.barcode,
      name: products.name,
      description: products.description,
      categoryId: products.categoryId,
      categoryName: productCategories.name,
      departmentId: products.departmentId,
      departmentName: departments.name,
      defaultLocationId: products.defaultLocationId,
      defaultLocationName: stockLocations.name,
      purchaseUnitId: products.purchaseUnitId,
      purchaseUnitCode: pu.code,
      stockUnitId: products.stockUnitId,
      stockUnitCode: su.code,
      sellingUnitId: products.sellingUnitId,
      purchaseToStockFactor: products.purchaseToStockFactor,
      purchasePrice: products.purchasePrice,
      sellingPrice: products.sellingPrice,
      minStockLevel: products.minStockLevel,
      reorderLevel: products.reorderLevel,
      isActive: products.isActive,
      isRecipeBased: products.isRecipeBased
    })
    .from(products)
    .leftJoin(productCategories, eq(products.categoryId, productCategories.id))
    .leftJoin(departments, eq(products.departmentId, departments.id))
    .leftJoin(stockLocations, eq(products.defaultLocationId, stockLocations.id))
    .leftJoin(pu, eq(products.purchaseUnitId, pu.id))
    .leftJoin(su, eq(products.stockUnitId, su.id))
    .where(eq(products.hotelId, auth.hotelId))
    .orderBy(asc(products.name));

  const stockRows = await db
    .select({
      productId: stockBalances.productId,
      total: sql<string>`coalesce(sum(${stockBalances.quantity}), 0)`
    })
    .from(stockBalances)
    .where(eq(stockBalances.hotelId, auth.hotelId))
    .groupBy(stockBalances.productId);

  const totals = new Map(stockRows.map((r) => [r.productId, Number(r.total)]));

  const data = rows.map((r) => {
    const totalStock = totals.get(r.id) ?? 0;
    const min = Number(r.minStockLevel);
    return {
      ...r,
      purchaseToStockFactor: Number(r.purchaseToStockFactor),
      purchasePrice: Number(r.purchasePrice),
      sellingPrice: Number(r.sellingPrice),
      minStockLevel: min,
      reorderLevel: Number(r.reorderLevel),
      totalStock,
      isLowStock: min > 0 && totalStock <= min
    };
  });

  return c.json({ data });
});

productRoutes.get('/products/:id', requirePermission('inventory.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const pu = alias(units, 'pu');
  const su = alias(units, 'su');

  const rows = await db
    .select({
      id: products.id,
      sku: products.sku,
      barcode: products.barcode,
      name: products.name,
      description: products.description,
      categoryId: products.categoryId,
      categoryName: productCategories.name,
      departmentId: products.departmentId,
      departmentName: departments.name,
      defaultLocationId: products.defaultLocationId,
      defaultLocationName: stockLocations.name,
      purchaseUnitId: products.purchaseUnitId,
      purchaseUnitCode: pu.code,
      stockUnitId: products.stockUnitId,
      stockUnitCode: su.code,
      sellingUnitId: products.sellingUnitId,
      purchaseToStockFactor: products.purchaseToStockFactor,
      purchasePrice: products.purchasePrice,
      sellingPrice: products.sellingPrice,
      minStockLevel: products.minStockLevel,
      reorderLevel: products.reorderLevel,
      isActive: products.isActive,
      isRecipeBased: products.isRecipeBased
    })
    .from(products)
    .leftJoin(productCategories, eq(products.categoryId, productCategories.id))
    .leftJoin(departments, eq(products.departmentId, departments.id))
    .leftJoin(stockLocations, eq(products.defaultLocationId, stockLocations.id))
    .leftJoin(pu, eq(products.purchaseUnitId, pu.id))
    .leftJoin(su, eq(products.stockUnitId, su.id))
    .where(and(eq(products.id, id), eq(products.hotelId, auth.hotelId)))
    .limit(1);
  if (!rows[0]) return c.json({ error: 'Product not found' }, 404);

  const stockRows = await db
    .select({
      total: sql<string>`coalesce(sum(${stockBalances.quantity}), 0)`
    })
    .from(stockBalances)
    .where(and(eq(stockBalances.hotelId, auth.hotelId), eq(stockBalances.productId, id)));

  const totalStock = Number(stockRows[0]?.total ?? 0);
  const min = Number(rows[0].minStockLevel);

  return c.json({
    data: {
      ...rows[0],
      purchaseToStockFactor: Number(rows[0].purchaseToStockFactor),
      purchasePrice: Number(rows[0].purchasePrice),
      sellingPrice: Number(rows[0].sellingPrice),
      minStockLevel: min,
      reorderLevel: Number(rows[0].reorderLevel),
      totalStock,
      isLowStock: min > 0 && totalStock <= min
    }
  });
});

productRoutes.post('/products', requirePermission('inventory.receive'), zValidator('json', productCreateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');

  const existing = await db.select({ id: products.id }).from(products)
    .where(and(eq(products.hotelId, auth.hotelId), eq(products.sku, body.sku))).limit(1);
  if (existing[0]) return c.json({ error: 'SKU already exists' }, 409);

  const refError = await validateProductRefs(db, auth.hotelId, body);
  if (refError) return c.json({ error: refError }, 400);

  const inserted = await db.insert(products).values({
    hotelId: auth.hotelId,
    sku: body.sku,
    barcode: body.barcode ?? null,
    name: body.name,
    description: body.description ?? null,
    categoryId: body.categoryId ?? null,
    departmentId: body.departmentId ?? null,
    defaultLocationId: body.defaultLocationId ?? null,
    purchaseUnitId: body.purchaseUnitId,
    stockUnitId: body.stockUnitId,
    sellingUnitId: body.sellingUnitId ?? null,
    purchaseToStockFactor: body.purchaseToStockFactor.toFixed(4),
    purchasePrice: body.purchasePrice.toFixed(2),
    sellingPrice: body.sellingPrice.toFixed(2),
    minStockLevel: body.minStockLevel.toFixed(3),
    reorderLevel: body.reorderLevel.toFixed(3),
    isActive: body.isActive ?? true,
    isRecipeBased: body.isRecipeBased ?? false
  }).returning();

  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'inventory.product.create',
    entityType: 'product',
    entityId: inserted[0]!.id,
    after: { sku: inserted[0]!.sku, name: inserted[0]!.name }
  });

  return c.json({ data: inserted[0] }, 201);
});

productRoutes.patch('/products/:id', requirePermission('inventory.receive'), zValidator('json', productUpdateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');

  const before = await db.select().from(products)
    .where(and(eq(products.id, id), eq(products.hotelId, auth.hotelId))).limit(1);
  if (!before[0]) return c.json({ error: 'Product not found' }, 404);

  if (body.sku && body.sku !== before[0].sku) {
    const dup = await db.select({ id: products.id }).from(products)
      .where(and(eq(products.hotelId, auth.hotelId), eq(products.sku, body.sku))).limit(1);
    if (dup[0] && dup[0].id !== id) return c.json({ error: 'SKU already exists' }, 409);
  }

  const refError = await validateProductRefs(db, auth.hotelId, body);
  if (refError) return c.json({ error: refError }, 400);

  const patch: Record<string, unknown> = { updatedAt: new Date() };
  const plainKeys = [
    'sku', 'barcode', 'name', 'description',
    'categoryId', 'departmentId', 'defaultLocationId',
    'purchaseUnitId', 'stockUnitId', 'sellingUnitId',
    'isActive', 'isRecipeBased'
  ] as const;
  for (const k of plainKeys) {
    if ((body as any)[k] !== undefined) patch[k] = (body as any)[k];
  }
  if (body.purchaseToStockFactor !== undefined) patch.purchaseToStockFactor = body.purchaseToStockFactor.toFixed(4);
  if (body.purchasePrice !== undefined) patch.purchasePrice = body.purchasePrice.toFixed(2);
  if (body.sellingPrice !== undefined) patch.sellingPrice = body.sellingPrice.toFixed(2);
  if (body.minStockLevel !== undefined) patch.minStockLevel = body.minStockLevel.toFixed(3);
  if (body.reorderLevel !== undefined) patch.reorderLevel = body.reorderLevel.toFixed(3);

  await db.update(products).set(patch as any).where(eq(products.id, id));

  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'inventory.product.update',
    entityType: 'product',
    entityId: id,
    before: before[0],
    after: body
  });

  return c.json({ ok: true });
});