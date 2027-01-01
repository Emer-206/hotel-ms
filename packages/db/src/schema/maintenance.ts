import {
  pgTable, uuid, text, timestamp, index, uniqueIndex
} from 'drizzle-orm/pg-core';
import { hotels } from './tenant';
import { users } from './security';
import { rooms } from './accommodation';

export const maintenanceRequests = pgTable(
  'maintenance_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    requestNumber: text('request_number').notNull(),
    roomId: uuid('room_id').references(() => rooms.id, { onDelete: 'set null' }),
    locationText: text('location_text'),
    title: text('title').notNull(),
    description: text('description'),
    priority: text('priority').notNull().default('normal'),
    status: text('status').notNull().default('open'), // open | in_progress | completed | cancelled
    reportedByUserId: uuid('reported_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    assignedToUserId: uuid('assigned_to_user_id').references(() => users.id, { onDelete: 'set null' }),
    technicianNotes: text('technician_notes'),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    completedByUserId: uuid('completed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    uniqueIndex('maintenance_requests_hotel_number_uq').on(t.hotelId, t.requestNumber),
    index('maintenance_requests_hotel_status_idx').on(t.hotelId, t.status)
  ]
);