import {
  pgTable, uuid, text, numeric, boolean, timestamp, uniqueIndex, index, integer
} from 'drizzle-orm/pg-core';
import { hotels } from './tenant';
import { users } from './security';
import { orders } from './pos';

export const buildings = pgTable(
  'buildings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex('buildings_hotel_code_uq').on(t.hotelId, t.code)]
);

export const floors = pgTable(
  'floors',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    buildingId: uuid('building_id').notNull().references(() => buildings.id, { onDelete: 'cascade' }),
    level: integer('level').notNull().default(0),
    name: text('name').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex('floors_hotel_building_level_uq').on(t.hotelId, t.buildingId, t.level)]
);

export const roomCategories = pgTable(
  'room_categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    baseRate: numeric('base_rate', { precision: 14, scale: 2 }).notNull().default('0'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex('room_categories_hotel_code_uq').on(t.hotelId, t.code)]
);

export const rooms = pgTable(
  'rooms',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    buildingId: uuid('building_id').notNull().references(() => buildings.id),
    floorId: uuid('floor_id').notNull().references(() => floors.id),
    categoryId: uuid('category_id').notNull().references(() => roomCategories.id),
    roomNumber: text('room_number').notNull(),
    rateOverride: numeric('rate_override', { precision: 14, scale: 2 }),
    status: text('status').notNull().default('available'), // available | reserved | occupied | cleaning | maintenance | inactive
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    uniqueIndex('rooms_hotel_number_uq').on(t.hotelId, t.roomNumber),
    index('rooms_hotel_status_idx').on(t.hotelId, t.status)
  ]
);

export const guests = pgTable(
  'guests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    phone: text('phone'),
    email: text('email'),
    idNumber: text('id_number'),
    nationality: text('nationality'),
    address: text('address'),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [index('guests_hotel_name_idx').on(t.hotelId, t.lastName, t.firstName)]
);

export const reservations = pgTable(
  'reservations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    reservationNumber: text('reservation_number').notNull(),
    guestId: uuid('guest_id').notNull().references(() => guests.id),
    status: text('status').notNull().default('booked'), // booked | checked_in | checked_out | cancelled | no_show
    checkInDate: timestamp('check_in_date', { withTimezone: true }).notNull(),
    checkOutDate: timestamp('check_out_date', { withTimezone: true }).notNull(),
    adults: integer('adults').notNull().default(1),
    children: integer('children').notNull().default(0),
    notes: text('notes'),
    roomTotal: numeric('room_total', { precision: 14, scale: 2 }).notNull().default('0'),
    chargesTotal: numeric('charges_total', { precision: 14, scale: 2 }).notNull().default('0'),
    depositTotal: numeric('deposit_total', { precision: 14, scale: 2 }).notNull().default('0'),
    paidTotal: numeric('paid_total', { precision: 14, scale: 2 }).notNull().default('0'),
    balanceDue: numeric('balance_due', { precision: 14, scale: 2 }).notNull().default('0'),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelReason: text('cancel_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    uniqueIndex('reservations_hotel_number_uq').on(t.hotelId, t.reservationNumber),
    index('reservations_hotel_status_idx').on(t.hotelId, t.status, t.checkInDate)
  ]
);

export const reservationRooms = pgTable('reservation_rooms', {
  id: uuid('id').primaryKey().defaultRandom(),
  reservationId: uuid('reservation_id').notNull().references(() => reservations.id, { onDelete: 'cascade' }),
  roomId: uuid('room_id').notNull().references(() => rooms.id),
  nightlyRate: numeric('nightly_rate', { precision: 14, scale: 2 }).notNull(),
  nights: integer('nights').notNull(),
  lineTotal: numeric('line_total', { precision: 14, scale: 2 }).notNull()
});

export const guestFolios = pgTable(
  'guest_folios',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    reservationId: uuid('reservation_id').notNull().references(() => reservations.id, { onDelete: 'cascade' }),
    guestId: uuid('guest_id').notNull().references(() => guests.id),
    status: text('status').notNull().default('open'), // open | closed
    totalCharges: numeric('total_charges', { precision: 14, scale: 2 }).notNull().default('0'),
    totalPayments: numeric('total_payments', { precision: 14, scale: 2 }).notNull().default('0'),
    balanceDue: numeric('balance_due', { precision: 14, scale: 2 }).notNull().default('0'),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex('guest_folios_reservation_uq').on(t.reservationId)]
);

export const guestCharges = pgTable(
  'guest_charges',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    folioId: uuid('folio_id').notNull().references(() => guestFolios.id, { onDelete: 'cascade' }),
    reservationId: uuid('reservation_id').notNull().references(() => reservations.id, { onDelete: 'cascade' }),
        orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    chargeType: text('charge_type').notNull(), // room_night | restaurant | bar | other
    description: text('description').notNull(),
    quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull().default('1'),
    unitPrice: numeric('unit_price', { precision: 14, scale: 2 }).notNull().default('0'),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    chargeDate: timestamp('charge_date', { withTimezone: true }).notNull().defaultNow(),
    postedByUserId: uuid('posted_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [index('guest_charges_folio_idx').on(t.folioId)]
);

export const folioPayments = pgTable(
  'folio_payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    folioId: uuid('folio_id').notNull().references(() => guestFolios.id, { onDelete: 'cascade' }),
    reservationId: uuid('reservation_id').notNull().references(() => reservations.id, { onDelete: 'cascade' }),
    method: text('method').notNull(), // cash | mtn | airtel | bank | credit
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    isDeposit: boolean('is_deposit').notNull().default(false),
    reference: text('reference'),
    receivedByUserId: uuid('received_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    paidAt: timestamp('paid_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [index('folio_payments_folio_idx').on(t.folioId)]
);

export const checkIns = pgTable('check_ins', {
  id: uuid('id').primaryKey().defaultRandom(),
  hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
  reservationId: uuid('reservation_id').notNull().references(() => reservations.id, { onDelete: 'cascade' }),
  roomId: uuid('room_id').notNull().references(() => rooms.id),
  checkedInByUserId: uuid('checked_in_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  checkedInAt: timestamp('checked_in_at', { withTimezone: true }).notNull().defaultNow(),
  notes: text('notes')
});

export const checkOuts = pgTable('check_outs', {
  id: uuid('id').primaryKey().defaultRandom(),
  hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
  reservationId: uuid('reservation_id').notNull().references(() => reservations.id, { onDelete: 'cascade' }),
  folioId: uuid('folio_id').notNull().references(() => guestFolios.id),
  checkedOutByUserId: uuid('checked_out_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  checkedOutAt: timestamp('checked_out_at', { withTimezone: true }).notNull().defaultNow(),
  totalCharges: numeric('total_charges', { precision: 14, scale: 2 }).notNull(),
  depositsApplied: numeric('deposits_applied', { precision: 14, scale: 2 }).notNull(),
  balanceDue: numeric('balance_due', { precision: 14, scale: 2 }).notNull(),
  notes: text('notes')
});