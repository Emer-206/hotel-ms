import { sql } from 'drizzle-orm';
import { pgTable, uuid, text, timestamp, jsonb, boolean, uniqueIndex, index } from 'drizzle-orm/pg-core';

export const hotels = pgTable(
  'hotels',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex('hotels_code_uq').on(t.code)]
);

export const hotelSettings = pgTable('hotel_settings', {
  hotelId: uuid('hotel_id')
    .primaryKey()
    .references(() => hotels.id, { onDelete: 'cascade' }),
  currencyCode: text('currency_code').notNull().default('UGX'),
  timezone: text('timezone').notNull().default('Africa/Kampala'),
  phone: text('phone'),
  email: text('email'),
  address: text('address'),
  receiptFooter: text('receipt_footer'),
  settings: jsonb('settings').notNull().default(sql`'{}'::jsonb`),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

export const departments = pgTable(
  'departments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    uniqueIndex('departments_hotel_code_uq').on(t.hotelId, t.code),
    index('departments_hotel_idx').on(t.hotelId)
  ]
);