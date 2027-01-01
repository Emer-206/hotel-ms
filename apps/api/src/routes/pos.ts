import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import {
  approvalRequests,
  cashHandovers,
  guestCharges,
  guestFolios,
  kitchenTickets,
  menuCategories,
  menuItems,
  orderItems,
  orders,
  orderStatusHistory,
  payments,
  products,
  recipeItems,
  recipes,
  reservations,
  restaurantTables,
  stockLocations,
  tillSessions,
  tillTransactions
} from '@hms/db';
import type { AppEnv } from '../types';
import { requireAuth, requirePermission } from '../middleware/auth';
import { writeAudit } from '../lib/audit';
import { applyStockMovement, BusinessError, nextDocumentNumber } from '../lib/stock';
import { postJournalEntry } from '@hms/accounting';

export const posRoutes = new Hono<AppEnv>();
posRoutes.use('*', requireAuth);

// ---------- Setup: Tables ----------
const tableSchema = z.object({
  code: z.string().trim().min(1).max(30).transform((s) => s.toUpperCase()),
  name: z.string().trim().min(1).max(100),
  area: z.string().trim().max(100).nullable().optional(),
  capacity: z.number().int().positive().max(100).optional()
});

posRoutes.get('/tables', requirePermission('pos.order.create'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const rows = await db.select().from(restaurantTables)
    .where(eq(restaurantTables.hotelId, auth.hotelId))
    .orderBy(asc(restaurantTables.name));
  return c.json({ data: rows });
});

posRoutes.post('/tables', requirePermission('pos.order.manage'), zValidator('json', tableSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');
  const dup = await db.select({ id: restaurantTables.id }).from(restaurantTables)
    .where(and(eq(restaurantTables.hotelId, auth.hotelId), eq(restaurantTables.code, body.code))).limit(1);
  if (dup[0]) return c.json({ error: 'Table code already exists' }, 409);
  const inserted = await db.insert(restaurantTables).values({
    hotelId: auth.hotelId,
    code: body.code,
    name: body.name,
    area: body.area ?? null,
    capacity: body.capacity ?? 4
  }).returning();
  await writeAudit(c, {
    hotelId: auth.hotelId, userId: auth.userId,
    action: 'pos.table.create', entityType: 'restaurant_table',
    entityId: inserted[0]!.id, after: inserted[0]
  });
  return c.json({ data: inserted[0] }, 201);
});

const tableUpdateSchema = tableSchema.partial().extend({ isActive: z.boolean().optional(), status: z.string().optional() });

posRoutes.patch('/tables/:id', requirePermission('pos.order.manage'), zValidator('json', tableUpdateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const before = await db.select().from(restaurantTables)
    .where(and(eq(restaurantTables.id, id), eq(restaurantTables.hotelId, auth.hotelId))).limit(1);
  if (!before[0]) return c.json({ error: 'Table not found' }, 404);
  const patch: Record<string, unknown> = {};
  for (const k of ['name', 'area', 'capacity', 'isActive', 'status'] as const) {
    if (body[k] !== undefined) patch[k] = body[k];
  }
  if (Object.keys(patch).length) await db.update(restaurantTables).set(patch as any).where(eq(restaurantTables.id, id));
  await writeAudit(c, {
    hotelId: auth.hotelId, userId: auth.userId,
    action: 'pos.table.update', entityType: 'restaurant_table',
    entityId: id, before: before[0], after: body
  });
  return c.json({ ok: true });
});

// ---------- Setup: Menu categories ----------
const menuCategorySchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(300).nullable().optional(),
  sortOrder: z.number().int().optional()
});

posRoutes.get('/menu-categories', requirePermission('pos.order.create'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const rows = await db.select().from(menuCategories)
    .where(eq(menuCategories.hotelId, auth.hotelId))
    .orderBy(asc(menuCategories.sortOrder), asc(menuCategories.name));
  return c.json({ data: rows });
});

posRoutes.post('/menu-categories', requirePermission('pos.order.manage'), zValidator('json', menuCategorySchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');
  const dup = await db.select({ id: menuCategories.id }).from(menuCategories)
    .where(and(eq(menuCategories.hotelId, auth.hotelId), eq(menuCategories.name, body.name))).limit(1);
  if (dup[0]) return c.json({ error: 'Category already exists' }, 409);
  const inserted = await db.insert(menuCategories).values({
    hotelId: auth.hotelId,
    name: body.name,
    description: body.description ?? null,
    sortOrder: body.sortOrder ?? 0
  }).returning();
  await writeAudit(c, {
    hotelId: auth.hotelId, userId: auth.userId,
    action: 'pos.menu_category.create', entityType: 'menu_category',
    entityId: inserted[0]!.id, after: inserted[0]
  });
  return c.json({ data: inserted[0] }, 201);
});

const menuCategoryUpdateSchema = menuCategorySchema.partial().extend({ isActive: z.boolean().optional() });

posRoutes.patch('/menu-categories/:id', requirePermission('pos.order.manage'), zValidator('json', menuCategoryUpdateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const before = await db.select().from(menuCategories)
    .where(and(eq(menuCategories.id, id), eq(menuCategories.hotelId, auth.hotelId))).limit(1);
  if (!before[0]) return c.json({ error: 'Category not found' }, 404);
  const patch: Record<string, unknown> = {};
  for (const k of ['name', 'description', 'sortOrder', 'isActive'] as const) {
    if (body[k] !== undefined) patch[k] = body[k];
  }
  if (Object.keys(patch).length) await db.update(menuCategories).set(patch as any).where(eq(menuCategories.id, id));
  await writeAudit(c, {
    hotelId: auth.hotelId, userId: auth.userId,
    action: 'pos.menu_category.update', entityType: 'menu_category',
    entityId: id, before: before[0], after: body
  });
  return c.json({ ok: true });
});

// ---------- Setup: Menu items ----------
const menuItemSchema = z.object({
  categoryId: z.string().uuid().nullable().optional(),
  productId: z.string().uuid(),
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  sellingPrice: z.number().nonnegative().optional(),
  sortOrder: z.number().int().optional(),
  isAvailable: z.boolean().optional()
});

posRoutes.get('/menu-items', requirePermission('pos.order.create'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const rows = await db
    .select({
      id: menuItems.id,
      categoryId: menuItems.categoryId,
      categoryName: menuCategories.name,
      productId: menuItems.productId,
      productName: products.name,
      productSku: products.sku,
      name: menuItems.name,
      description: menuItems.description,
      sellingPrice: menuItems.sellingPrice,
      sortOrder: menuItems.sortOrder,
      isAvailable: menuItems.isAvailable,
      isActive: menuItems.isActive
    })
    .from(menuItems)
    .leftJoin(menuCategories, eq(menuItems.categoryId, menuCategories.id))
    .innerJoin(products, eq(menuItems.productId, products.id))
    .where(eq(menuItems.hotelId, auth.hotelId))
    .orderBy(asc(menuItems.sortOrder), asc(menuItems.name));
  return c.json({ data: rows.map((r) => ({ ...r, sellingPrice: Number(r.sellingPrice) })) });
});

posRoutes.post('/menu-items', requirePermission('pos.order.manage'), zValidator('json', menuItemSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');
  const prod = await db.select().from(products)
    .where(and(eq(products.id, body.productId), eq(products.hotelId, auth.hotelId))).limit(1);
  if (!prod[0]) return c.json({ error: 'Product not found' }, 400);
  const dup = await db.select({ id: menuItems.id }).from(menuItems)
    .where(and(eq(menuItems.hotelId, auth.hotelId), eq(menuItems.productId, body.productId))).limit(1);
  if (dup[0]) return c.json({ error: 'Product already on menu' }, 409);
  if (body.categoryId) {
    const cat = await db.select({ id: menuCategories.id }).from(menuCategories)
      .where(and(eq(menuCategories.id, body.categoryId), eq(menuCategories.hotelId, auth.hotelId))).limit(1);
    if (!cat[0]) return c.json({ error: 'Category not found' }, 400);
  }
  const price = body.sellingPrice !== undefined ? body.sellingPrice : Number(prod[0].sellingPrice);
  const inserted = await db.insert(menuItems).values({
    hotelId: auth.hotelId,
    categoryId: body.categoryId ?? null,
    productId: body.productId,
    name: body.name ?? prod[0].name,
    description: body.description ?? null,
    sellingPrice: price.toFixed(2),
    sortOrder: body.sortOrder ?? 0,
    isAvailable: body.isAvailable ?? true
  }).returning();
  await writeAudit(c, {
    hotelId: auth.hotelId, userId: auth.userId,
    action: 'pos.menu_item.create', entityType: 'menu_item',
    entityId: inserted[0]!.id, after: inserted[0]
  });
  return c.json({ data: inserted[0] }, 201);
});

const menuItemUpdateSchema = menuItemSchema.partial().extend({ isActive: z.boolean().optional() });

posRoutes.patch('/menu-items/:id', requirePermission('pos.order.manage'), zValidator('json', menuItemUpdateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const before = await db.select().from(menuItems)
    .where(and(eq(menuItems.id, id), eq(menuItems.hotelId, auth.hotelId))).limit(1);
  if (!before[0]) return c.json({ error: 'Menu item not found' }, 404);
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  for (const k of ['categoryId', 'name', 'description', 'sortOrder', 'isAvailable', 'isActive'] as const) {
    if (body[k] !== undefined) patch[k] = body[k];
  }
  if (body.sellingPrice !== undefined) patch.sellingPrice = body.sellingPrice.toFixed(2);
  await db.update(menuItems).set(patch as any).where(eq(menuItems.id, id));
  await writeAudit(c, {
    hotelId: auth.hotelId, userId: auth.userId,
    action: 'pos.menu_item.update', entityType: 'menu_item',
    entityId: id, before: before[0], after: body
  });
  return c.json({ ok: true });
});

// ---------- Orders ----------
const orderItemInputSchema = z.object({
  menuItemId: z.string().uuid().nullable().optional(),
  productId: z.string().uuid(),
  quantity: z.number().positive(),
  unitPrice: z.number().nonnegative().optional(),
  notes: z.string().trim().max(300).nullable().optional()
});

const orderCreateSchema = z.object({
  orderType: z.enum(['dine_in', 'takeaway', 'bar', 'room_service']).default('dine_in'),
  tableId: z.string().uuid().nullable().optional(),
  guestName: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  items: z.array(orderItemInputSchema).min(1)
});

posRoutes.get('/orders', requirePermission('pos.order.create'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const status = c.req.query('status');
  const limitParam = Number(c.req.query('limit') ?? '100');
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(1, Math.trunc(limitParam)), 300) : 100;
  const conditions = [eq(orders.hotelId, auth.hotelId)];
  if (status) conditions.push(eq(orders.status, status));
  const rows = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      orderType: orders.orderType,
      tableId: orders.tableId,
      tableName: restaurantTables.name,
      guestName: orders.guestName,
      status: orders.status,
      total: orders.total,
      cogsAmount: orders.cogsAmount,
      paidAmount: orders.paidAmount,
      balanceDue: orders.balanceDue,
      paymentStatus: orders.paymentStatus,
      createdAt: orders.createdAt,
      servedAt: orders.servedAt
    })
    .from(orders)
    .leftJoin(restaurantTables, eq(orders.tableId, restaurantTables.id))
    .where(and(...conditions))
    .orderBy(desc(orders.createdAt))
    .limit(limit);
  return c.json({
    data: rows.map((r) => ({
      ...r,
      total: Number(r.total),
      cogsAmount: Number(r.cogsAmount),
      paidAmount: Number(r.paidAmount),
      balanceDue: Number(r.balanceDue)
    }))
  });
});

posRoutes.get('/orders/:id', requirePermission('pos.order.create'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const row = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      orderType: orders.orderType,
      tableId: orders.tableId,
      tableName: restaurantTables.name,
      guestName: orders.guestName,
      notes: orders.notes,
      status: orders.status,
      subtotal: orders.subtotal,
      discountTotal: orders.discountTotal,
      total: orders.total,
      cogsAmount: orders.cogsAmount,
      paidAmount: orders.paidAmount,
      balanceDue: orders.balanceDue,
      paymentStatus: orders.paymentStatus,
      servedAt: orders.servedAt,
      createdAt: orders.createdAt
    })
    .from(orders)
    .leftJoin(restaurantTables, eq(orders.tableId, restaurantTables.id))
    .where(and(eq(orders.id, id), eq(orders.hotelId, auth.hotelId)))
    .limit(1);
  if (!row[0]) return c.json({ error: 'Order not found' }, 404);

  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, id)).orderBy(asc(orderItems.createdAt));
  const history = await db.select().from(orderStatusHistory).where(eq(orderStatusHistory.orderId, id)).orderBy(asc(orderStatusHistory.createdAt));
  const tickets = await db.select().from(kitchenTickets).where(eq(kitchenTickets.orderId, id)).orderBy(desc(kitchenTickets.createdAt));
  const pays = await db.select().from(payments).where(eq(payments.orderId, id)).orderBy(desc(payments.createdAt));

  return c.json({
    order: {
      ...row[0],
      subtotal: Number(row[0].subtotal),
      discountTotal: Number(row[0].discountTotal),
      total: Number(row[0].total),
      cogsAmount: Number(row[0].cogsAmount),
      paidAmount: Number(row[0].paidAmount),
      balanceDue: Number(row[0].balanceDue)
    },
    items: items.map((i) => ({
      ...i,
      quantity: Number(i.quantity),
      unitPrice: Number(i.unitPrice),
      lineTotal: Number(i.lineTotal)
    })),
    history,
    tickets,
    payments: pays.map((p) => ({ ...p, amount: Number(p.amount) }))
  });
});

posRoutes.post('/orders', requirePermission('pos.order.create'), zValidator('json', orderCreateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const body = c.req.valid('json');

  try {
    const result = await db.transaction(async (tx) => {
      if (body.tableId) {
        const t = await tx.select().from(restaurantTables)
          .where(and(eq(restaurantTables.id, body.tableId), eq(restaurantTables.hotelId, auth.hotelId))).limit(1);
        if (!t[0]) throw new BusinessError('Table not found');
      }
      const productIds = Array.from(new Set(body.items.map((i) => i.productId)));
      const prods = await tx.select().from(products)
        .where(and(eq(products.hotelId, auth.hotelId), inArray(products.id, productIds)));
      const prodMap = new Map(prods.map((p) => [p.id, p]));
      for (const it of body.items) {
        if (!prodMap.has(it.productId)) throw new BusinessError('Product not found');
      }

      const menuItemIds = body.items.map((i) => i.menuItemId).filter((x): x is string => Boolean(x));
      const menuMap = new Map<string, any>();
      if (menuItemIds.length) {
        const mrows = await tx.select().from(menuItems)
          .where(and(eq(menuItems.hotelId, auth.hotelId), inArray(menuItems.id, menuItemIds)));
        for (const m of mrows) menuMap.set(m.id, m);
      }

      let subtotal = 0;
      const lines = body.items.map((it) => {
        const prod = prodMap.get(it.productId)!;
        const menu = it.menuItemId ? menuMap.get(it.menuItemId) : null;
        const unitPrice = it.unitPrice !== undefined ? it.unitPrice : menu ? Number(menu.sellingPrice) : Number(prod.sellingPrice);
        const lineTotal = unitPrice * it.quantity;
        subtotal += lineTotal;
        return {
          productId: it.productId,
          menuItemId: it.menuItemId ?? null,
          nameSnapshot: menu?.name ?? prod.name,
          quantity: it.quantity,
          unitPrice,
          lineTotal,
          notes: it.notes ?? null
        };
      });

      const orderNumber = await nextDocumentNumber(tx, orders, orders.orderNumber, auth.hotelId, 'ORD');
      const inserted = await tx.insert(orders).values({
        hotelId: auth.hotelId,
        orderNumber,
        orderType: body.orderType,
        tableId: body.tableId ?? null,
        waiterUserId: auth.userId,
        guestName: body.guestName ?? null,
        notes: body.notes ?? null,
        status: 'open',
        subtotal: subtotal.toFixed(2),
        discountTotal: '0.00',
        total: subtotal.toFixed(2),
        paidAmount: '0.00',
        balanceDue: subtotal.toFixed(2),
        createdByUserId: auth.userId
      }).returning();
      const order = inserted[0]!;

      await tx.insert(orderItems).values(lines.map((l) => ({
        orderId: order.id,
        productId: l.productId,
        menuItemId: l.menuItemId,
        nameSnapshot: l.nameSnapshot,
        quantity: l.quantity.toFixed(3),
        unitPrice: l.unitPrice.toFixed(2),
        lineTotal: l.lineTotal.toFixed(2),
        notes: l.notes
      })));

      await tx.insert(orderStatusHistory).values({
        orderId: order.id,
        fromStatus: null,
        toStatus: 'open',
        changedByUserId: auth.userId
      });

      return order;
    });

    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'pos.order.create', entityType: 'order',
      entityId: result.id, after: { orderNumber: result.orderNumber, total: result.total }
    });
    return c.json({ data: result }, 201);
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

posRoutes.post('/orders/:id/send-to-kitchen', requirePermission('pos.order.manage'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  try {
    await db.transaction(async (tx) => {
      const rows = await tx.select().from(orders)
        .where(and(eq(orders.id, id), eq(orders.hotelId, auth.hotelId))).limit(1);
      const order = rows[0];
      if (!order) throw new BusinessError('Order not found');
      if (['served', 'paid', 'cancelled'].includes(order.status)) throw new BusinessError('Order cannot be sent to kitchen');

      const ticketNumber = await nextDocumentNumber(tx, kitchenTickets, kitchenTickets.ticketNumber, auth.hotelId, 'TKT');
      await tx.insert(kitchenTickets).values({
        hotelId: auth.hotelId,
        orderId: order.id,
        ticketNumber,
        status: 'pending'
      });
      await tx.update(orders).set({ status: 'sent_to_kitchen', updatedAt: new Date() }).where(eq(orders.id, id));
      await tx.insert(orderStatusHistory).values({
        orderId: order.id, fromStatus: order.status, toStatus: 'sent_to_kitchen', changedByUserId: auth.userId
      });
    });
    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'pos.order.send_to_kitchen', entityType: 'order', entityId: id
    });
    return c.json({ ok: true });
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

posRoutes.post('/orders/:id/serve', requirePermission('pos.order.serve'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');

  try {
    let cogsTotal = 0;
    await db.transaction(async (tx) => {
      const rows = await tx.select().from(orders)
        .where(and(eq(orders.id, id), eq(orders.hotelId, auth.hotelId))).limit(1);
      const order = rows[0];
      if (!order) throw new BusinessError('Order not found');
      if (order.servedAt) throw new BusinessError('Order already served');
      if (['paid', 'cancelled'].includes(order.status)) throw new BusinessError('Order cannot be served');

      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, id));
      const productIds = Array.from(new Set(items.map((i) => i.productId)));
      const recipeRows = await tx.select().from(recipes)
        .where(and(eq(recipes.hotelId, auth.hotelId), inArray(recipes.productId, productIds)));
      const recipeIds = recipeRows.map((r) => r.id);
      const recipeItemRows = recipeIds.length
        ? await tx.select().from(recipeItems).where(inArray(recipeItems.recipeId, recipeIds))
        : [];
      const itemsByRecipe = new Map<string, typeof recipeItemRows>();
      for (const ri of recipeItemRows) {
        const arr = itemsByRecipe.get(ri.recipeId) ?? [];
        arr.push(ri);
        itemsByRecipe.set(ri.recipeId, arr);
      }
      const recipeByProduct = new Map(recipeRows.map((r) => [r.productId, r]));

      // Fallback location
      const fallbackLocRows = await tx.select({ id: stockLocations.id }).from(stockLocations)
        .where(and(eq(stockLocations.hotelId, auth.hotelId), eq(stockLocations.isActive, true)))
        .orderBy(asc(stockLocations.name)).limit(1);
      const fallbackLocationId = fallbackLocRows[0]?.id;
      if (!fallbackLocationId) throw new BusinessError('No active stock location configured');

      // Load all products involved (order items + ingredients)
      const ingredientIds = new Set<string>();
      for (const r of recipeRows) {
        for (const ri of itemsByRecipe.get(r.id) ?? []) ingredientIds.add(ri.ingredientProductId);
      }
      const allProductIds = Array.from(new Set([...productIds, ...ingredientIds]));
      const allProds = await tx.select().from(products)
        .where(and(eq(products.hotelId, auth.hotelId), inArray(products.id, allProductIds)));
      const prodMap = new Map(allProds.map((p) => [p.id, p]));

      for (const item of items) {
        const recipe = recipeByProduct.get(item.productId);
        const qty = Number(item.quantity);
        if (recipe) {
          const ingredients = itemsByRecipe.get(recipe.id) ?? [];
          for (const ing of ingredients) {
            const need = qty * Number(ing.quantity);
            const ingProd = prodMap.get(ing.ingredientProductId);
            if (!ingProd) throw new BusinessError('Ingredient product missing');
            const locId = ingProd.defaultLocationId ?? fallbackLocationId;
            const movement = await applyStockMovement(tx, {
              hotelId: auth.hotelId,
              productId: ing.ingredientProductId,
              locationId: locId,
              movementType: 'order_consumption',
              quantityChange: -need,
              referenceType: 'order',
              referenceId: order.id,
              reason: `Order ${order.orderNumber}`,
              performedByUserId: auth.userId
            });
            cogsTotal += Math.abs(Number(movement?.valueChange ?? 0));
          }
        } else {
          // No recipe: deduct the product itself
          const prod = prodMap.get(item.productId)!;
          const locId = prod.defaultLocationId ?? fallbackLocationId;
          const movement = await applyStockMovement(tx, {
            hotelId: auth.hotelId,
            productId: item.productId,
            locationId: locId,
            movementType: 'order_consumption',
            quantityChange: -qty,
            referenceType: 'order',
            referenceId: order.id,
            reason: `Order ${order.orderNumber}`,
            performedByUserId: auth.userId
          });
          cogsTotal += Math.abs(Number(movement?.valueChange ?? 0));
        }
      }

      await tx.update(orders).set({
        status: 'served',
        servedAt: new Date(),
        cogsAmount: cogsTotal.toFixed(2),
        updatedAt: new Date()
      }).where(eq(orders.id, id));
      await tx.insert(orderStatusHistory).values({
        orderId: id, fromStatus: order.status, toStatus: 'served', changedByUserId: auth.userId
      });

      // If table occupied, mark available
      if (order.tableId) {
        await tx.update(restaurantTables).set({ status: 'available' }).where(eq(restaurantTables.id, order.tableId));
      }

      const revCode = order.orderType === 'bar' ? '4020' : '4010';
      const total = Number(order.total);
      const jeLines: any[] = [
        { accountCode: '1100', debit: total, memo: `Order ${order.orderNumber}` },
        { accountCode: revCode, credit: total, memo: `Order ${order.orderNumber}` }
      ];
      if (cogsTotal > 0) {
        jeLines.push({ accountCode: '5000', debit: cogsTotal, memo: `COGS ${order.orderNumber}` });
        jeLines.push({ accountCode: '1200', credit: cogsTotal, memo: `Inventory ${order.orderNumber}` });
      }
      await postJournalEntry(tx, {
        hotelId: auth.hotelId,
        description: `Order ${order.orderNumber} served`,
        referenceType: 'order',
        referenceId: order.id,
        postedByUserId: auth.userId,
        lines: jeLines
      });
    });

    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'pos.order.serve', entityType: 'order', entityId: id,
      after: { cogs: cogsTotal }
    });
    return c.json({ ok: true, cogsAmount: cogsTotal });
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

posRoutes.post('/orders/:id/cancel', requirePermission('pos.order.manage'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));
  try {
    await db.transaction(async (tx) => {
      const rows = await tx.select().from(orders)
        .where(and(eq(orders.id, id), eq(orders.hotelId, auth.hotelId))).limit(1);
      const order = rows[0];
      if (!order) throw new BusinessError('Order not found');
      if (['served', 'paid', 'cancelled'].includes(order.status)) throw new BusinessError('Order cannot be cancelled');
      await tx.update(orders).set({
        status: 'cancelled',
        cancelledAt: new Date(),
        cancelReason: body.reason ?? null,
        updatedAt: new Date()
      }).where(eq(orders.id, id));
      await tx.insert(orderStatusHistory).values({
        orderId: id, fromStatus: order.status, toStatus: 'cancelled', changedByUserId: auth.userId, notes: body.reason ?? null
      });
    });
    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'pos.order.cancel', entityType: 'order', entityId: id, after: body
    });
    return c.json({ ok: true });
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

// ---------- Payments (Phase 4 lightweight; till confirmation Phase 5) ----------
const paymentSchema = z.object({
  method: z.enum(['cash', 'mtn', 'airtel', 'bank', 'credit', 'room']),
  amount: z.number().positive(),
  reference: z.string().trim().max(120).nullable().optional(),
  idempotencyKey: z.string().trim().min(8).max(100).optional(),
  reservationId: z.string().uuid().optional()
});

posRoutes.post('/orders/:id/payments', requirePermission('pos.payment.record'), zValidator('json', paymentSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  if (body.idempotencyKey) {
    const existing = await db.select().from(payments)
      .where(and(
        eq(payments.hotelId, auth.hotelId),
        eq(payments.idempotencyKey, body.idempotencyKey)
      )).limit(1);
    if (existing[0]) return c.json({ data: existing[0], idempotent: true }, 200);
  }

  try {
    const result = await db.transaction(async (tx) => {
      const rows = await tx.select().from(orders)
        .where(and(eq(orders.id, id), eq(orders.hotelId, auth.hotelId))).limit(1);
      const order = rows[0];
      if (!order) throw new BusinessError('Order not found');
      if (order.status === 'cancelled') throw new BusinessError('Order cancelled');

      const inserted = await tx.insert(payments).values({
        hotelId: auth.hotelId,
        orderId: order.id,
        method: body.method,
        amount: body.amount.toFixed(2),
        status: 'confirmed',
        reference: body.reference ?? null,
        idempotencyKey: body.idempotencyKey ?? null,
        receivedByUserId: auth.userId,
        confirmedByUserId: auth.userId
      }).returning();

      const newPaid = Number(order.paidAmount) + body.amount;
      const total = Number(order.total);
      const balance = Math.max(0, total - newPaid);
      const paymentStatus = balance <= 0.0001 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';
      await tx.update(orders).set({
        paidAmount: newPaid.toFixed(2),
        balanceDue: balance.toFixed(2),
        paymentStatus,
        status: paymentStatus === 'paid' ? 'paid' : order.status,
        updatedAt: new Date()
      }).where(eq(orders.id, id));

      if (body.method === 'cash') {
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
            transactionType: 'cash_sale',
            amount: body.amount.toFixed(2),
            direction: 'in',
            referenceType: 'payment',
            referenceId: inserted[0]!.id,
            description: `Order ${order.orderNumber} cash payment`,
            performedByUserId: auth.userId
          });
        } else {
          const handoverNumber = await nextDocumentNumber(tx, cashHandovers, cashHandovers.handoverNumber, auth.hotelId, 'HND');
          await tx.insert(cashHandovers).values({
            hotelId: auth.hotelId,
            handoverNumber,
            fromUserId: auth.userId,
            orderId: order.id,
            paymentId: inserted[0]!.id,
            amount: body.amount.toFixed(2),
            status: 'pending',
            notes: `Cash collected for order ${order.orderNumber}`
          });
        }
      }

      if (body.method === 'room') {
        if (!body.reservationId) throw new BusinessError('reservationId is required for room charge');
        const resRow = (await tx.select().from(reservations)
          .where(and(eq(reservations.id, body.reservationId), eq(reservations.hotelId, auth.hotelId))).limit(1))[0];
        if (!resRow) throw new BusinessError('Reservation not found');
        if (resRow.status !== 'checked_in') throw new BusinessError('Only checked-in guests can charge to room');

        const folioRow = (await tx.select().from(guestFolios)
          .where(eq(guestFolios.reservationId, body.reservationId)).limit(1))[0];
        if (!folioRow || folioRow.status !== 'open') throw new BusinessError('Guest folio is not open');

        const chargeType = order.orderType === 'bar' ? 'bar' : 'restaurant';
        await tx.insert(guestCharges).values({
          hotelId: auth.hotelId, folioId: folioRow.id,
          reservationId: body.reservationId, orderId: order.id,
          chargeType,
          description: `POS Order ${order.orderNumber}`,
          quantity: '1', unitPrice: body.amount.toFixed(2),
          amount: body.amount.toFixed(2), postedByUserId: auth.userId
        });

        const newCharges = Number(folioRow.totalCharges) + body.amount;
        const newBalance = newCharges - Number(folioRow.totalPayments);
        await tx.update(guestFolios).set({
          totalCharges: newCharges.toFixed(2), balanceDue: newBalance.toFixed(2), updatedAt: new Date()
        }).where(eq(guestFolios.id, folioRow.id));
        await tx.update(reservations).set({
          chargesTotal: newCharges.toFixed(2), balanceDue: newBalance.toFixed(2), updatedAt: new Date()
        }).where(eq(reservations.id, body.reservationId));
      }

      if (body.method !== 'credit' && body.method !== 'room') {
        const acct = body.method === 'cash' ? '1000' : body.method === 'mtn' ? '1010' : body.method === 'airtel' ? '1020' : '1030';
        await postJournalEntry(tx, {
          hotelId: auth.hotelId,
          description: `Payment for order ${order.orderNumber} (${body.method})`,
          referenceType: 'payment',
          referenceId: inserted[0]!.id,
          postedByUserId: auth.userId,
          lines: [
            { accountCode: acct, debit: body.amount, memo: `Payment ${order.orderNumber}` },
            { accountCode: '1100', credit: body.amount, memo: `AR ${order.orderNumber}` }
          ]
        });
      }

      return inserted[0]!;
    });
    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'pos.payment.record', entityType: 'payment', entityId: result.id,
      after: { orderId: id, amount: body.amount, method: body.method }
    });
    return c.json({ data: result }, 201);
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

// ---------- Payment reversal request ----------
const paymentReversalSchema = z.object({
  reason: z.string().trim().min(3).max(500)
});

posRoutes.post('/orders/:id/payments/:paymentId/reversal-request', requirePermission('pos.payment.record'), zValidator('json', paymentReversalSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const { id: orderId, paymentId } = c.req.param();
  const { reason } = c.req.valid('json');

  const pay = await db.select().from(payments)
    .where(and(
      eq(payments.id, paymentId),
      eq(payments.orderId, orderId),
      eq(payments.hotelId, auth.hotelId)
    )).limit(1);
  if (!pay[0]) return c.json({ error: 'Payment not found' }, 404);
  if (pay[0].status === 'reversed') return c.json({ error: 'Payment already reversed' }, 409);
  if (pay[0].method === 'credit') return c.json({ error: 'Credit payments are reversed at journal level' }, 400);

  const existing = await db.select().from(approvalRequests)
    .where(and(
      eq(approvalRequests.hotelId, auth.hotelId),
      eq(approvalRequests.requestType, 'payment_reversal'),
      eq(approvalRequests.entityId, paymentId),
      eq(approvalRequests.status, 'pending')
    )).limit(1);
  if (existing[0]) return c.json({ error: 'A reversal request is already pending for this payment' }, 409);

  const ins = await db.insert(approvalRequests).values({
    hotelId: auth.hotelId,
    requestType: 'payment_reversal',
    entityType: 'payment',
    entityId: paymentId,
    amount: pay[0].amount,
    reason,
    requestedByUserId: auth.userId
  }).returning();

  await writeAudit(c, {
    hotelId: auth.hotelId, userId: auth.userId,
    action: 'pos.payment.reversal.request', entityType: 'payment',
    entityId: paymentId, after: { reason, amount: pay[0].amount }
  });
  return c.json({ data: ins[0] }, 201);
});

// ---------- Order item modification (only while order is open) ----------
const addOrderItemSchema = z.object({
  menuItemId: z.string().uuid().nullable().optional(),
  productId: z.string().uuid(),
  quantity: z.number().positive(),
  unitPrice: z.number().nonnegative().optional(),
  notes: z.string().trim().max(300).nullable().optional()
});

posRoutes.post('/orders/:id/items', requirePermission('pos.order.manage'), zValidator('json', addOrderItemSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');

  try {
    await db.transaction(async (tx) => {
      const order = (await tx.select().from(orders)
        .where(and(eq(orders.id, id), eq(orders.hotelId, auth.hotelId))).limit(1))[0];
      if (!order) throw new BusinessError('Order not found');
      if (order.status !== 'open') throw new BusinessError('Items can only be added to open orders (before kitchen send)');

      const prod = (await tx.select().from(products)
        .where(and(eq(products.id, body.productId), eq(products.hotelId, auth.hotelId))).limit(1))[0];
      if (!prod) throw new BusinessError('Product not found');

      let menuItem: any = null;
      if (body.menuItemId) {
        const mi = (await tx.select().from(menuItems)
          .where(and(eq(menuItems.id, body.menuItemId), eq(menuItems.hotelId, auth.hotelId))).limit(1))[0];
        if (mi) menuItem = mi;
      }

      const unitPrice = body.unitPrice !== undefined
        ? body.unitPrice
        : menuItem ? Number(menuItem.sellingPrice) : Number(prod.sellingPrice);
      const lineTotal = unitPrice * body.quantity;

      await tx.insert(orderItems).values({
        orderId: id,
        productId: body.productId,
        menuItemId: body.menuItemId ?? null,
        nameSnapshot: menuItem ? menuItem.name : prod.name,
        quantity: body.quantity.toFixed(3),
        unitPrice: unitPrice.toFixed(2),
        lineTotal: lineTotal.toFixed(2),
        notes: body.notes ?? null
      });

      const all = (await tx.select().from(orderItems).where(eq(orderItems.orderId, id))) as any[];
      const newSubtotal = all.reduce((s, it) => s + Number(it.lineTotal), 0);
      const newBalance = Math.max(0, newSubtotal - Number(order.paidAmount));
      await tx.update(orders).set({
        subtotal: newSubtotal.toFixed(2),
        total: newSubtotal.toFixed(2),
        balanceDue: newBalance.toFixed(2),
        updatedAt: new Date()
      }).where(eq(orders.id, id));
    });

    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'pos.order.item.add', entityType: 'order', entityId: id,
      after: { productId: body.productId, quantity: body.quantity }
    });
    return c.json({ ok: true }, 201);
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

posRoutes.delete('/orders/:id/items/:itemId', requirePermission('pos.order.manage'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const { id, itemId } = c.req.param();

  try {
    await db.transaction(async (tx) => {
      const order = (await tx.select().from(orders)
        .where(and(eq(orders.id, id), eq(orders.hotelId, auth.hotelId))).limit(1))[0];
      if (!order) throw new BusinessError('Order not found');
      if (order.status !== 'open') throw new BusinessError('Items can only be removed from open orders');

      await tx.delete(orderItems).where(and(eq(orderItems.id, itemId), eq(orderItems.orderId, id)));

      const all = (await tx.select().from(orderItems).where(eq(orderItems.orderId, id))) as any[];
      const newSubtotal = all.reduce((s, it) => s + Number(it.lineTotal), 0);
      const newBalance = Math.max(0, newSubtotal - Number(order.paidAmount));
      await tx.update(orders).set({
        subtotal: newSubtotal.toFixed(2),
        total: newSubtotal.toFixed(2),
        balanceDue: newBalance.toFixed(2),
        updatedAt: new Date()
      }).where(eq(orders.id, id));
    });

    await writeAudit(c, {
      hotelId: auth.hotelId, userId: auth.userId,
      action: 'pos.order.item.remove', entityType: 'order', entityId: id,
      after: { itemId }
    });
    return c.json({ ok: true });
  } catch (err) {
    if (err instanceof BusinessError) return c.json({ error: err.message }, 400);
    throw err;
  }
});

// ---------- Kitchen ----------
posRoutes.get('/kitchen/tickets', requirePermission('kitchen.view'), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const status = c.req.query('status');
  const conditions = [eq(kitchenTickets.hotelId, auth.hotelId)];
  if (status) conditions.push(eq(kitchenTickets.status, status));
  const rows = await db
    .select({
      id: kitchenTickets.id,
      ticketNumber: kitchenTickets.ticketNumber,
      orderId: kitchenTickets.orderId,
      orderNumber: orders.orderNumber,
      orderType: orders.orderType,
      tableName: restaurantTables.name,
      guestName: orders.guestName,
      status: kitchenTickets.status,
      notes: kitchenTickets.notes,
      createdAt: kitchenTickets.createdAt,
      startedAt: kitchenTickets.startedAt,
      readyAt: kitchenTickets.readyAt,
      completedAt: kitchenTickets.completedAt
    })
    .from(kitchenTickets)
    .innerJoin(orders, eq(kitchenTickets.orderId, orders.id))
    .leftJoin(restaurantTables, eq(orders.tableId, restaurantTables.id))
    .where(and(...conditions))
    .orderBy(asc(kitchenTickets.createdAt))
    .limit(200);

  const orderIds = rows.map((r) => r.orderId);
  const items = orderIds.length
    ? await db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds))
    : [];
  const itemsByOrder = new Map<string, any[]>();
  for (const it of items) {
    const arr = itemsByOrder.get(it.orderId) ?? [];
    arr.push({
      id: it.id,
      name: it.nameSnapshot,
      quantity: Number(it.quantity),
      notes: it.notes
    });
    itemsByOrder.set(it.orderId, arr);
  }
  return c.json({
    data: rows.map((r) => ({
      ...r,
      items: itemsByOrder.get(r.orderId) ?? []
    }))
  });
});

const ticketUpdateSchema = z.object({
  status: z.enum(['pending', 'preparing', 'ready', 'completed', 'cancelled']),
  notes: z.string().trim().max(500).nullable().optional()
});

posRoutes.patch('/kitchen/tickets/:id', requirePermission('kitchen.update'), zValidator('json', ticketUpdateSchema), async (c) => {
  const auth = c.get('auth');
  const db = c.get('db');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const before = await db.select().from(kitchenTickets)
    .where(and(eq(kitchenTickets.id, id), eq(kitchenTickets.hotelId, auth.hotelId))).limit(1);
  if (!before[0]) return c.json({ error: 'Ticket not found' }, 404);

  const now = new Date();
  const patch: Record<string, unknown> = { status: body.status };
  if (body.status === 'preparing' && !before[0].startedAt) {
    patch.startedAt = now;
    patch.preparedByUserId = auth.userId;
  }
  if (body.status === 'ready' && !before[0].readyAt) patch.readyAt = now;
  if (body.status === 'completed' && !before[0].completedAt) patch.completedAt = now;

  await db.update(kitchenTickets).set(patch as any).where(eq(kitchenTickets.id, id));

  if (body.status === 'ready' || body.status === 'preparing') {
    await db.update(orders).set({ status: body.status === 'ready' ? 'ready' : 'preparing', updatedAt: now })
      .where(eq(orders.id, before[0].orderId));
  }

  await writeAudit(c, {
    hotelId: auth.hotelId, userId: auth.userId,
    action: 'kitchen.ticket.update', entityType: 'kitchen_ticket', entityId: id, after: body
  });
  return c.json({ ok: true });
});