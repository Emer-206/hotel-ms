import { pgTable, uuid, text, numeric, boolean, timestamp, uniqueIndex, index, primaryKey } from 'drizzle-orm/pg-core';
import { hotels, departments } from './tenant';
import { users } from './security';

export const units = pgTable(
  'units',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex('units_hotel_code_uq').on(t.hotelId, t.code)]
);

export const unitConversions = pgTable(
  'unit_conversions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    fromUnitId: uuid('from_unit_id').notNull().references(() => units.id, { onDelete: 'cascade' }),
    toUnitId: uuid('to_unit_id').notNull().references(() => units.id, { onDelete: 'cascade' }),
    factor: numeric('factor', { precision: 14, scale: 4 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex('unit_conversions_uq').on(t.hotelId, t.fromUnitId, t.toUnitId)]
);

export const productCategories = pgTable(
  'product_categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex('product_categories_hotel_name_uq').on(t.hotelId, t.name)]
);

export const stockLocations = pgTable(
  'stock_locations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex('stock_locations_hotel_code_uq').on(t.hotelId, t.code)]
);

export const suppliers = pgTable(
  'suppliers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    contactPerson: text('contact_person'),
    phone: text('phone'),
    email: text('email'),
    address: text('address'),
    notes: text('notes'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [index('suppliers_hotel_name_idx').on(t.hotelId, t.name)]
);

export const products = pgTable(
  'products',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id').references(() => productCategories.id, { onDelete: 'set null' }),
    sku: text('sku').notNull(),
    barcode: text('barcode'),
    name: text('name').notNull(),
    description: text('description'),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    defaultLocationId: uuid('default_location_id').references(() => stockLocations.id, { onDelete: 'set null' }),
    purchaseUnitId: uuid('purchase_unit_id').notNull().references(() => units.id),
    stockUnitId: uuid('stock_unit_id').notNull().references(() => units.id),
    sellingUnitId: uuid('selling_unit_id').references(() => units.id),
    purchaseToStockFactor: numeric('purchase_to_stock_factor', { precision: 14, scale: 4 }).notNull().default('1'),
    purchasePrice: numeric('purchase_price', { precision: 14, scale: 2 }).notNull().default('0'),
    sellingPrice: numeric('selling_price', { precision: 14, scale: 2 }).notNull().default('0'),
    minStockLevel: numeric('min_stock_level', { precision: 14, scale: 3 }).notNull().default('0'),
    reorderLevel: numeric('reorder_level', { precision: 14, scale: 3 }).notNull().default('0'),
    isActive: boolean('is_active').notNull().default(true),
    isRecipeBased: boolean('is_recipe_based').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    uniqueIndex('products_hotel_sku_uq').on(t.hotelId, t.sku),
    index('products_hotel_name_idx').on(t.hotelId, t.name)
  ]
);

export const stockReceipts = pgTable(
  'stock_receipts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    receiptNumber: text('receipt_number').notNull(),
    supplierId: uuid('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
    locationId: uuid('location_id').notNull().references(() => stockLocations.id),
    receivedByUserId: uuid('received_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    invoiceRef: text('invoice_ref'),
    notes: text('notes'),
    totalCost: numeric('total_cost', { precision: 14, scale: 2 }).notNull().default('0'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex('stock_receipts_hotel_number_uq').on(t.hotelId, t.receiptNumber)]
);

export const stockReceiptItems = pgTable('stock_receipt_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  receiptId: uuid('receipt_id').notNull().references(() => stockReceipts.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').notNull().references(() => products.id),
  quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
  purchaseUnitId: uuid('purchase_unit_id').notNull().references(() => units.id),
  conversionFactor: numeric('conversion_factor', { precision: 14, scale: 4 }).notNull(),
  stockQuantity: numeric('stock_quantity', { precision: 14, scale: 3 }).notNull(),
  unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).notNull(),
  lineTotal: numeric('line_total', { precision: 14, scale: 2 }).notNull()
});

export const stockTransfers = pgTable(
  'stock_transfers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    transferNumber: text('transfer_number').notNull(),
    fromLocationId: uuid('from_location_id').notNull().references(() => stockLocations.id),
    toLocationId: uuid('to_location_id').notNull().references(() => stockLocations.id),
    status: text('status').notNull().default('completed'),
    notes: text('notes'),
    requestedByUserId: uuid('requested_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true })
  },
  (t) => [uniqueIndex('stock_transfers_hotel_number_uq').on(t.hotelId, t.transferNumber)]
);

export const stockTransferItems = pgTable('stock_transfer_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  transferId: uuid('transfer_id').notNull().references(() => stockTransfers.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').notNull().references(() => products.id),
  quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
  unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).notNull().default('0'),
  lineValue: numeric('line_value', { precision: 14, scale: 2 }).notNull().default('0')
});

export const stockAdjustments = pgTable(
  'stock_adjustments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    adjustmentNumber: text('adjustment_number').notNull(),
    locationId: uuid('location_id').notNull().references(() => stockLocations.id),
    adjustmentType: text('adjustment_type').notNull(),
    status: text('status').notNull().default('posted'),
    reason: text('reason').notNull(),
    notes: text('notes'),
    requestedByUserId: uuid('requested_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    approvedByUserId: uuid('approved_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex('stock_adjustments_hotel_number_uq').on(t.hotelId, t.adjustmentNumber)]
);

export const stockAdjustmentItems = pgTable('stock_adjustment_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  adjustmentId: uuid('adjustment_id').notNull().references(() => stockAdjustments.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').notNull().references(() => products.id),
  quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
  unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).notNull().default('0'),
  lineValue: numeric('line_value', { precision: 14, scale: 2 }).notNull().default('0'),
  reason: text('reason')
});

export const stockCounts = pgTable(
  'stock_counts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    countNumber: text('count_number').notNull(),
    locationId: uuid('location_id').notNull().references(() => stockLocations.id),
    status: text('status').notNull().default('draft'),
    notes: text('notes'),
    countedByUserId: uuid('counted_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    postedByUserId: uuid('posted_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    postedAt: timestamp('posted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex('stock_counts_hotel_number_uq').on(t.hotelId, t.countNumber)]
);

export const stockCountItems = pgTable('stock_count_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  countId: uuid('count_id').notNull().references(() => stockCounts.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').notNull().references(() => products.id),
  systemQuantity: numeric('system_quantity', { precision: 14, scale: 3 }).notNull().default('0'),
  countedQuantity: numeric('counted_quantity', { precision: 14, scale: 3 }).notNull().default('0'),
  difference: numeric('difference', { precision: 14, scale: 3 }).notNull().default('0'),
  reason: text('reason'),
  unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).notNull().default('0'),
  adjustmentValue: numeric('adjustment_value', { precision: 14, scale: 2 }).notNull().default('0')
});

export const recipes = pgTable(
  'recipes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex('recipes_hotel_product_uq').on(t.hotelId, t.productId)]
);

export const recipeItems = pgTable('recipe_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  recipeId: uuid('recipe_id').notNull().references(() => recipes.id, { onDelete: 'cascade' }),
  ingredientProductId: uuid('ingredient_product_id').notNull().references(() => products.id),
  quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
  notes: text('notes')
});

export const stockBalances = pgTable(
  'stock_balances',
  {
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
    locationId: uuid('location_id').notNull().references(() => stockLocations.id, { onDelete: 'cascade' }),
    quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull().default('0'),
    avgCost: numeric('avg_cost', { precision: 14, scale: 2 }).notNull().default('0'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [primaryKey({ columns: [t.hotelId, t.productId, t.locationId] })]
);

export const stockMovements = pgTable(
  'stock_movements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').notNull().references(() => products.id),
    locationId: uuid('location_id').notNull().references(() => stockLocations.id),
    movementType: text('movement_type').notNull(),
    quantityChange: numeric('quantity_change', { precision: 14, scale: 3 }).notNull(),
    unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).notNull().default('0'),
    valueChange: numeric('value_change', { precision: 14, scale: 2 }).notNull().default('0'),
    referenceType: text('reference_type'),
    referenceId: uuid('reference_id'),
    transferId: uuid('transfer_id').references(() => stockTransfers.id, { onDelete: 'set null' }),
    reason: text('reason'),
    notes: text('notes'),
    performedByUserId: uuid('performed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    index('stock_movements_hotel_product_idx').on(t.hotelId, t.productId, t.createdAt),
    index('stock_movements_hotel_location_idx').on(t.hotelId, t.locationId, t.createdAt)
  ]
);