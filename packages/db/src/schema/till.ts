import {
  pgTable, uuid, text, numeric, timestamp, uniqueIndex, index
} from 'drizzle-orm/pg-core';
import { hotels } from './tenant';
import { users } from './security';
import { orders, payments } from './pos';

export const tillSessions = pgTable(
  'till_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    tillNumber: text('till_number').notNull(),
    businessDate: text('business_date'),
    cashierUserId: uuid('cashier_user_id').notNull().references(() => users.id),
    status: text('status').notNull().default('open'), // open | closed
    openingFloat: numeric('opening_float', { precision: 14, scale: 2 }).notNull().default('0'),
    expectedClosing: numeric('expected_closing', { precision: 14, scale: 2 }),
    countedClosing: numeric('counted_closing', { precision: 14, scale: 2 }),
    variance: numeric('variance', { precision: 14, scale: 2 }),
    varianceReason: text('variance_reason'),
    notes: text('notes'),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    closedByUserId: uuid('closed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    uniqueIndex('till_sessions_hotel_number_uq').on(t.hotelId, t.tillNumber),
    index('till_sessions_hotel_status_idx').on(t.hotelId, t.status, t.openedAt)
  ]
);

export const tillTransactions = pgTable(
  'till_transactions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    tillSessionId: uuid('till_session_id').notNull().references(() => tillSessions.id, { onDelete: 'cascade' }),
    transactionType: text('transaction_type').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    direction: text('direction').notNull(), // in | out
    referenceType: text('reference_type'),
    referenceId: uuid('reference_id'),
    description: text('description'),
    performedByUserId: uuid('performed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [index('till_transactions_session_idx').on(t.tillSessionId, t.occurredAt)]
);

export const cashHandovers = pgTable(
  'cash_handovers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    handoverNumber: text('handover_number').notNull(),
    fromUserId: uuid('from_user_id').notNull().references(() => users.id),
    toUserId: uuid('to_user_id').references(() => users.id, { onDelete: 'set null' }),
    tillSessionId: uuid('till_session_id').references(() => tillSessions.id, { onDelete: 'set null' }),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    paymentId: uuid('payment_id').references(() => payments.id, { onDelete: 'set null' }),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    status: text('status').notNull().default('pending'), // pending | confirmed | cancelled
    notes: text('notes'),
    collectedAt: timestamp('collected_at', { withTimezone: true }).notNull().defaultNow(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    uniqueIndex('cash_handovers_hotel_number_uq').on(t.hotelId, t.handoverNumber),
    index('cash_handovers_hotel_status_idx').on(t.hotelId, t.status)
  ]
);