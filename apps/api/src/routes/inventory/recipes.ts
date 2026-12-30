import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { products, recipeItems, recipes, units } from '@hms/db';
import type { AppEnv } from '../../types';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { writeAudit } from '../../lib/audit';

export const recipeRoutes = new Hono<AppEnv>();
recipeRoutes.use('*', requireAuth);

const recipeItemSchema = z.object({
  ingredientProductId: z.string().uuid(),
  quantity: z.number().positive(),
  notes: z.string().trim().max(300).nullable().optional()
});

const recipeCreateSchema = z.object({
  productId: z.string().uuid(),
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  items: z.array(recipeItemSchema).min(1)
});

const recipeUpdateSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  items: z.array(recipeItemSchema).optional()
});

recipeRoutes.get('/recipes', requirePermission('inventory.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');

  const recipeRows = await db
    .select({
      id: recipes.id,
      productId: recipes.productId,
      productName: products.name,
      productSku: products.sku,
      name: recipes.name,
      description: recipes.description,
      isActive: recipes.isActive
    })
    .from(recipes)
    .innerJoin(products, eq(recipes.productId, products.id))
    .where(eq(recipes.hotelId, auth.hotelId))
    .orderBy(desc(recipes.createdAt));

  if (recipeRows.length === 0) return c.json({ data: [] });

  const recipeIds = recipeRows.map((r) => r.id);
  const ingProd = alias(products, 'ing_prod');
  const ingUnit = alias(units, 'ing_unit');

  const itemRows = await db
    .select({
      id: recipeItems.id,
      recipeId: recipeItems.recipeId,
      ingredientProductId: recipeItems.ingredientProductId,
      ingredientName: ingProd.name,
      ingredientSku: ingProd.sku,
      unitCode: ingUnit.code,
      quantity: recipeItems.quantity,
      notes: recipeItems.notes
    })
    .from(recipeItems)
    .innerJoin(ingProd, eq(recipeItems.ingredientProductId, ingProd.id))
    .leftJoin(ingUnit, eq(ingProd.stockUnitId, ingUnit.id))
    .where(inArray(recipeItems.recipeId, recipeIds))
    .orderBy(asc(recipeItems.id));

  const itemsByRecipe = new Map<string, any[]>();
  for (const it of itemRows) {
    const arr = itemsByRecipe.get(it.recipeId) ?? [];
    arr.push({
      id: it.id,
      ingredientProductId: it.ingredientProductId,
      ingredientName: it.ingredientName,
      ingredientSku: it.ingredientSku,
      unitCode: it.unitCode,
      quantity: Number(it.quantity),
      notes: it.notes
    });
    itemsByRecipe.set(it.recipeId, arr);
  }

  const data = recipeRows.map((r) => ({
    ...r,
    items: itemsByRecipe.get(r.id) ?? []
  }));

  return c.json({ data });
});

recipeRoutes.post('/recipes', requirePermission('inventory.receive'), zValidator('json', recipeCreateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');

  const prod = await db.select().from(products)
    .where(and(eq(products.id, body.productId), eq(products.hotelId, auth.hotelId))).limit(1);
  if (!prod[0]) return c.json({ error: 'Product not found' }, 400);

  const existing = await db.select({ id: recipes.id }).from(recipes)
    .where(and(eq(recipes.hotelId, auth.hotelId), eq(recipes.productId, body.productId))).limit(1);
  if (existing[0]) return c.json({ error: 'A recipe already exists for this product' }, 409);

  const ingredientIds = Array.from(new Set(body.items.map((i) => i.ingredientProductId)));
  if (ingredientIds.includes(body.productId)) {
    return c.json({ error: 'A recipe cannot use its own product as an ingredient' }, 400);
  }
  const ingRows = await db.select({ id: products.id }).from(products)
    .where(and(eq(products.hotelId, auth.hotelId), inArray(products.id, ingredientIds)));
  if (ingRows.length !== ingredientIds.length) {
    return c.json({ error: 'One or more ingredients not found' }, 400);
  }

  const name = body.name && body.name.trim().length > 0 ? body.name.trim() : `${prod[0].name} Recipe`;

  const inserted = await db.transaction(async (tx) => {
    const rec = await tx.insert(recipes).values({
      hotelId: auth.hotelId,
      productId: body.productId,
      name,
      description: body.description ?? null
    }).returning();
    const recipeId = rec[0]!.id;
    await tx.insert(recipeItems).values(body.items.map((it) => ({
      recipeId,
      ingredientProductId: it.ingredientProductId,
      quantity: it.quantity.toFixed(3),
      notes: it.notes ?? null
    })));
    return rec[0]!;
  });

  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'inventory.recipe.create',
    entityType: 'recipe',
    entityId: inserted.id,
    after: { name: inserted.name, productId: inserted.productId }
  });

  return c.json({ data: inserted }, 201);
});

recipeRoutes.patch('/recipes/:id', requirePermission('inventory.receive'), zValidator('json', recipeUpdateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');

  const before = await db.select().from(recipes)
    .where(and(eq(recipes.id, id), eq(recipes.hotelId, auth.hotelId))).limit(1);
  if (!before[0]) return c.json({ error: 'Recipe not found' }, 404);

  if (body.items) {
    const ingredientIds = Array.from(new Set(body.items.map((i) => i.ingredientProductId)));
    if (ingredientIds.includes(before[0].productId)) {
      return c.json({ error: 'A recipe cannot use its own product as an ingredient' }, 400);
    }
    const ingRows = await db.select({ id: products.id }).from(products)
      .where(and(eq(products.hotelId, auth.hotelId), inArray(products.id, ingredientIds)));
    if (ingRows.length !== ingredientIds.length) {
      return c.json({ error: 'One or more ingredients not found' }, 400);
    }
  }

  await db.transaction(async (tx) => {
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (body.name !== undefined) patch.name = body.name;
    if (body.description !== undefined) patch.description = body.description;
    if (Object.keys(patch).length > 1) {
      await tx.update(recipes).set(patch as any).where(eq(recipes.id, id));
    }
    if (body.items) {
      await tx.delete(recipeItems).where(eq(recipeItems.recipeId, id));
      await tx.insert(recipeItems).values(body.items.map((it) => ({
        recipeId: id,
        ingredientProductId: it.ingredientProductId,
        quantity: it.quantity.toFixed(3),
        notes: it.notes ?? null
      })));
    }
  });

  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'inventory.recipe.update',
    entityType: 'recipe',
    entityId: id,
    before: before[0],
    after: body
  });

  return c.json({ ok: true });
});

recipeRoutes.delete('/recipes/:id', requirePermission('inventory.receive'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');

  const before = await db.select().from(recipes)
    .where(and(eq(recipes.id, id), eq(recipes.hotelId, auth.hotelId))).limit(1);
  if (!before[0]) return c.json({ error: 'Recipe not found' }, 404);

  await db.delete(recipes).where(eq(recipes.id, id));

  await writeAudit(c, {
    hotelId: auth.hotelId,
    userId: auth.userId,
    action: 'inventory.recipe.delete',
    entityType: 'recipe',
    entityId: id,
    before: before[0]
  });

  return c.json({ ok: true });
});