import {
  pgTable, uuid, text, numeric, boolean, timestamp, uniqueIndex, index, integer
} from 'drizzle-orm/pg-core';
import { hotels } from './tenant';
import { users } from './security';

export const venues = pgTable(
  'venues',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    capacity: integer('capacity'),
    baseRate: numeric('base_rate', { precision: 14, scale: 2 }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex('venues_hotel_code_uq').on(t.hotelId, t.code)]
);

export const eventBookings = pgTable(
  'event_bookings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    bookingNumber: text('booking_number').notNull(),
    venueId: uuid('venue_id').references(() => venues.id, { onDelete: 'set null' }),
    guestName: text('guest_name').notNull(),
    guestPhone: text('guest_phone'),
    guestEmail: text('guest_email'),
    eventType: text('event_type').notNull().default('other'), // wedding | conference | birthday | corporate | other
    eventDate: timestamp('event_date', { withTimezone: true }).notNull(),
    startTime: text('start_time'),
    endTime: text('end_time'),
    expectedGuests: integer('expected_guests'),
    status: text('status').notNull().default('booked'), // booked | completed | cancelled
    quotedAmount: numeric('quoted_amount', { precision: 14, scale: 2 }).notNull().default('0'),
    paidTotal: numeric('paid_total', { precision: 14, scale: 2 }).notNull().default('0'),
    balanceDue: numeric('balance_due', { precision: 14, scale: 2 }).notNull().default('0'),
    expensesTotal: numeric('expenses_total', { precision: 14, scale: 2 }).notNull().default('0'),
    notes: text('notes'),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelReason: text('cancel_reason'),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    uniqueIndex('event_bookings_hotel_number_uq').on(t.hotelId, t.bookingNumber),
    index('event_bookings_hotel_status_idx').on(t.hotelId, t.status, t.eventDate)
  ]
);

export const eventServices = pgTable('event_services', {
  id: uuid('id').primaryKey().defaultRandom(),
  bookingId: uuid('booking_id').notNull().references(() => eventBookings.id, { onDelete: 'cascade' }),
  description: text('description').notNull(),
  quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull().default('1'),
  unitPrice: numeric('unit_price', { precision: 14, scale: 2 }).notNull().default('0'),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull().default('0'),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

export const eventPayments = pgTable(
  'event_payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    bookingId: uuid('booking_id').notNull().references(() => eventBookings.id, { onDelete: 'cascade' }),
    method: text('method').notNull(), // cash | mtn | airtel | bank
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    isDeposit: boolean('is_deposit').notNull().default(true),
    reference: text('reference'),
    receivedByUserId: uuid('received_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    paidAt: timestamp('paid_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [index('event_payments_booking_idx').on(t.bookingId)]
);

export const eventExpenses = pgTable(
  'event_expenses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    bookingId: uuid('booking_id').notNull().references(() => eventBookings.id, { onDelete: 'cascade' }),
    description: text('description').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    paymentSource: text('payment_source').notNull(), // cash_till | cash_office | bank | credit
    reference: text('reference'),
    recordedByUserId: uuid('recorded_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    incurredAt: timestamp('incurred_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [index('event_expenses_booking_idx').on(t.bookingId)]
);