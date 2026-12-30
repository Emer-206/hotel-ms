import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, asc, eq } from 'drizzle-orm';
import { departments, productCategories, stockLocations, suppliers, unitConversions, units } from '@hms/db';
import type { AppEnv } from '../../types';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { writeAudit } from '../../lib/audit';

export const setupRoutes = new Hono<AppEnv>();
setupRoutes.use('*', requireAuth);

const unitSchema = z.object({
  code: z.string().trim().min(1).max(20).transform((s) => s.toUpperCase()),
  name: z.string().trim().min(1).max(60)
});

const unitUpdateSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  isActive: z.boolean().optional()
});

const conversionSchema = z.object({
  fromUnitId: z.string().uuid(),
  toUnitId: z.string().uuid(),
  factor: z.number().positive()
});

const categorySchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(300).nullable().optional()
});

const categoryUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(300).nullable().optional(),
  isActive: z.boolean().optional()
});

const locationSchema = z.object({
  code: z.string().trim().min(1).max(30).transform((s) => s.toUpperCase()),
  name: z.string().trim().min(1).max(100),
  departmentId: z.string().uuid().nullable().optional()
});

const locationUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  departmentId: z.string().uuid().nullable().optional(),
  isActive: z.boolean().optional()
});

const supplierSchema = z.object({
  name: z.string().trim().min(1).max(150),
  contactPerson: z.string().trim().max(100).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  email: z.string().trim().email().nullable().optional(),
  address: z.string().trim().max(300).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional()
});

const supplierUpdateSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  contactPerson: z.string().trim().max(100).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  email: z.string().trim().email().nullable().optional(),
  address: z.string().trim().max(300).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  isActive: z.boolean().optional()
});

// Units
setupRoutes.get('/units', requirePermission('inventory.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const rows = await db
    .select()
    .from(units)
    .where(eq(units.hotelId, auth.hotelId))
    .orderBy(asc(units.name));
  return c.json({ data: rows });
});

setupRoutes.post('/units', requirePermission('inventory.receive'), zValidator('json', unitSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');
  const existing = await db
    .select({ id: units.id })
    .from(units)
    .where(and(eq(units.hotelId, auth.hotelId), eq(units.code, body.code)))
    .limit(1);
  if (existing[0]) return c.json({ error: 'Unit code already exists' }, 409);
  const inserted = await db
    .insert(units)
    .values({ hotelId: auth.hotelId, code: body.code, name: body.name })
    .returning();
  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'inventory.unit.create',
    entityType: 'unit',
    entityId: inserted[0]!.id,
    after: inserted[0]
  });
  return c.json({ data: inserted[0] }, 201);
});

setupRoutes.patch('/units/:id', requirePermission('inventory.receive'), zValidator('json', unitUpdateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const before = await db
    .select()
    .from(units)
    .where(and(eq(units.id, id), eq(units.hotelId, auth.hotelId)))
    .limit(1);
  if (!before[0]) return c.json({ error: 'Unit not found' }, 404);
  const patch: Record<string, unknown> = {};
  if (body.name !== undefined) patch.name = body.name;
  if (body.isActive !== undefined) patch.isActive = body.isActive;
  if (Object.keys(patch).length > 0) await db.update(units).set(patch as any).where(eq(units.id, id));
  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'inventory.unit.update',
    entityType: 'unit',
    entityId: id,
    before: before[0],
    after: body
  });
  return c.json({ ok: true });
});

// Unit conversions
setupRoutes.get('/unit-conversions', requirePermission('inventory.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const [convRows, unitRows] = await Promise.all([
    db.select().from(unitConversions).where(eq(unitConversions.hotelId, auth.hotelId)).orderBy(asc(unitConversions.createdAt)),
    db.select().from(units).where(eq(units.hotelId, auth.hotelId))
  ]);
  const byId = new Map(unitRows.map((u) => [u.id, u]));
  return c.json({
    data: convRows.map((r) => ({
      ...r,
      factor: Number(r.factor),
      fromUnitCode: byId.get(r.fromUnitId)?.code ?? '?',
      fromUnitName: byId.get(r.fromUnitId)?.name ?? '?',
      toUnitCode: byId.get(r.toUnitId)?.code ?? '?',
      toUnitName: byId.get(r.toUnitId)?.name ?? '?'
    }))
  });
});

setupRoutes.post('/unit-conversions', requirePermission('inventory.receive'), zValidator('json', conversionSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');
  if (body.fromUnitId === body.toUnitId) return c.json({ error: 'From and to units must differ' }, 400);

  const unitRows = await db
    .select({ id: units.id })
    .from(units)
    .where(and(eq(units.hotelId, auth.hotelId), eq(units.id, body.fromUnitId)))
    .limit(1);
  if (!unitRows[0]) return c.json({ error: 'From unit not found' }, 400);
  const toRows = await db
    .select({ id: units.id })
    .from(units)
    .where(and(eq(units.hotelId, auth.hotelId), eq(units.id, body.toUnitId)))
    .limit(1);
  if (!toRows[0]) return c.json({ error: 'To unit not found' }, 400);

  const existing = await db
    .select({ id: unitConversions.id })
    .from(unitConversions)
    .where(
      and(
        eq(unitConversions.hotelId, auth.hotelId),
        eq(unitConversions.fromUnitId, body.fromUnitId),
        eq(unitConversions.toUnitId, body.toUnitId)
      )
    )
    .limit(1);
  if (existing[0]) return c.json({ error: 'Conversion already exists' }, 409);

  const inserted = await db
    .insert(unitConversions)
    .values({
      hotelId: auth.hotelId,
      fromUnitId: body.fromUnitId,
      toUnitId: body.toUnitId,
      factor: body.factor.toFixed(4)
    })
    .returning();

  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'inventory.conversion.create',
    entityType: 'unit_conversion',
    entityId: inserted[0]!.id,
    after: inserted[0]
  });
  return c.json({ data: inserted[0] }, 201);
});

setupRoutes.delete('/unit-conversions/:id', requirePermission('inventory.receive'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const before = await db
    .select()
    .from(unitConversions)
    .where(and(eq(unitConversions.id, id), eq(unitConversions.hotelId, auth.hotelId)))
    .limit(1);
  if (!before[0]) return c.json({ error: 'Conversion not found' }, 404);
  await db.delete(unitConversions).where(eq(unitConversions.id, id));
  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'inventory.conversion.delete',
    entityType: 'unit_conversion',
    entityId: id,
    before: before[0]
  });
  return c.json({ ok: true });
});

// Categories
setupRoutes.get('/categories', requirePermission('inventory.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const rows = await db
    .select()
    .from(productCategories)
    .where(eq(productCategories.hotelId, auth.hotelId))
    .orderBy(asc(productCategories.name));
  return c.json({ data: rows });
});

setupRoutes.post('/categories', requirePermission('inventory.receive'), zValidator('json', categorySchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');
  const existing = await db
    .select({ id: productCategories.id })
    .from(productCategories)
    .where(and(eq(productCategories.hotelId, auth.hotelId), eq(productCategories.name, body.name)))
    .limit(1);
  if (existing[0]) return c.json({ error: 'Category already exists' }, 409);
  const inserted = await db
    .insert(productCategories)
    .values({
      hotelId: auth.hotelId,
      name: body.name,
      description: body.description ?? null
    })
    .returning();
  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'inventory.category.create',
    entityType: 'product_category',
    entityId: inserted[0]!.id,
    after: inserted[0]
  });
  return c.json({ data: inserted[0] }, 201);
});

setupRoutes.patch('/categories/:id', requirePermission('inventory.receive'), zValidator('json', categoryUpdateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const before = await db
    .select()
    .from(productCategories)
    .where(and(eq(productCategories.id, id), eq(productCategories.hotelId, auth.hotelId)))
    .limit(1);
  if (!before[0]) return c.json({ error: 'Category not found' }, 404);
  const patch: Record<string, unknown> = {};
  if (body.name !== undefined) patch.name = body.name;
  if (body.description !== undefined) patch.description = body.description;
  if (body.isActive !== undefined) patch.isActive = body.isActive;
  if (Object.keys(patch).length > 0) await db.update(productCategories).set(patch as any).where(eq(productCategories.id, id));
  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'inventory.category.update',
    entityType: 'product_category',
    entityId: id,
    before: before[0],
    after: body
  });
  return c.json({ ok: true });
});

setupRoutes.delete('/categories/:id', requirePermission('inventory.receive'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const before = await db
    .select()
    .from(productCategories)
    .where(and(eq(productCategories.id, id), eq(productCategories.hotelId, auth.hotelId)))
    .limit(1);
  if (!before[0]) return c.json({ error: 'Category not found' }, 404);
  await db.delete(productCategories).where(eq(productCategories.id, id));
  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'inventory.category.delete',
    entityType: 'product_category',
    entityId: id,
    before: before[0]
  });
  return c.json({ ok: true });
});

// Locations
setupRoutes.get('/locations', requirePermission('inventory.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const rows = await db
    .select({
      id: stockLocations.id,
      code: stockLocations.code,
      name: stockLocations.name,
      departmentId: stockLocations.departmentId,
      departmentName: departments.name,
      isActive: stockLocations.isActive,
      createdAt: stockLocations.createdAt
    })
    .from(stockLocations)
    .leftJoin(departments, eq(stockLocations.departmentId, departments.id))
    .where(eq(stockLocations.hotelId, auth.hotelId))
    .orderBy(asc(stockLocations.name));
  return c.json({ data: rows });
});

setupRoutes.post('/locations', requirePermission('inventory.receive'), zValidator('json', locationSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');
  const existing = await db
    .select({ id: stockLocations.id })
    .from(stockLocations)
    .where(and(eq(stockLocations.hotelId, auth.hotelId), eq(stockLocations.code, body.code)))
    .limit(1);
  if (existing[0]) return c.json({ error: 'Location code already exists' }, 409);
  if (body.departmentId) {
    const dept = await db
      .select({ id: departments.id })
      .from(departments)
      .where(and(eq(departments.id, body.departmentId), eq(departments.hotelId, auth.hotelId)))
      .limit(1);
    if (!dept[0]) return c.json({ error: 'Department not found' }, 400);
  }
  const inserted = await db
    .insert(stockLocations)
    .values({
      hotelId: auth.hotelId,
      code: body.code,
      name: body.name,
      departmentId: body.departmentId ?? null
    })
    .returning();
  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'inventory.location.create',
    entityType: 'stock_location',
    entityId: inserted[0]!.id,
    after: inserted[0]
  });
  return c.json({ data: inserted[0] }, 201);
});

setupRoutes.patch('/locations/:id', requirePermission('inventory.receive'), zValidator('json', locationUpdateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const before = await db
    .select()
    .from(stockLocations)
    .where(and(eq(stockLocations.id, id), eq(stockLocations.hotelId, auth.hotelId)))
    .limit(1);
  if (!before[0]) return c.json({ error: 'Location not found' }, 404);
  if (body.departmentId) {
    const dept = await db
      .select({ id: departments.id })
      .from(departments)
      .where(and(eq(departments.id, body.departmentId), eq(departments.hotelId, auth.hotelId)))
      .limit(1);
    if (!dept[0]) return c.json({ error: 'Department not found' }, 400);
  }
  const patch: Record<string, unknown> = {};
  if (body.name !== undefined) patch.name = body.name;
  if (body.departmentId !== undefined) patch.departmentId = body.departmentId;
  if (body.isActive !== undefined) patch.isActive = body.isActive;
  if (Object.keys(patch).length > 0) await db.update(stockLocations).set(patch as any).where(eq(stockLocations.id, id));
  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'inventory.location.update',
    entityType: 'stock_location',
    entityId: id,
    before: before[0],
    after: body
  });
  return c.json({ ok: true });
});

// Suppliers
setupRoutes.get('/suppliers', requirePermission('inventory.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const rows = await db
    .select()
    .from(suppliers)
    .where(eq(suppliers.hotelId, auth.hotelId))
    .orderBy(asc(suppliers.name));
  return c.json({ data: rows });
});

setupRoutes.post('/suppliers', requirePermission('inventory.receive'), zValidator('json', supplierSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');
  const inserted = await db
    .insert(suppliers)
    .values({
      hotelId: auth.hotelId,
      name: body.name,
      contactPerson: body.contactPerson ?? null,
      phone: body.phone ?? null,
      email: body.email ?? null,
      address: body.address ?? null,
      notes: body.notes ?? null
    })
    .returning();
  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'inventory.supplier.create',
    entityType: 'supplier',
    entityId: inserted[0]!.id,
    after: inserted[0]
  });
  return c.json({ data: inserted[0] }, 201);
});

setupRoutes.patch('/suppliers/:id', requirePermission('inventory.receive'), zValidator('json', supplierUpdateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const before = await db
    .select()
    .from(suppliers)
    .where(and(eq(suppliers.id, id), eq(suppliers.hotelId, auth.hotelId)))
    .limit(1);
  if (!before[0]) return c.json({ error: 'Supplier not found' }, 404);
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  for (const key of ['name', 'contactPerson', 'phone', 'email', 'address', 'notes', 'isActive'] as const) {
    if (body[key] !== undefined) patch[key] = body[key];
  }
  await db.update(suppliers).set(patch as any).where(eq(suppliers.id, id));
  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'inventory.supplier.update',
    entityType: 'supplier',
    entityId: id,
    before: before[0],
    after: body
  });
  return c.json({ ok: true });
});