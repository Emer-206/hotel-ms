import {
  pgTable, uuid, text, numeric, boolean, timestamp, uniqueIndex, index
} from 'drizzle-orm/pg-core';
import { hotels } from './tenant';
import { users } from './security';

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    type: text('type').notNull(), // asset | liability | equity | revenue | expense
    normalBalance: text('normal_balance').notNull(), // debit | credit
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex('accounts_hotel_code_uq').on(t.hotelId, t.code)]
);

export const accountingPeriods = pgTable(
  'accounting_periods',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    startDate: timestamp('start_date', { withTimezone: true }).notNull(),
    endDate: timestamp('end_date', { withTimezone: true }).notNull(),
    status: text('status').notNull().default('open'), // open | closed
    closedByUserId: uuid('closed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [index('accounting_periods_hotel_idx').on(t.hotelId, t.startDate, t.endDate)]
);

export const journalEntries = pgTable(
  'journal_entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    entryNumber: text('entry_number').notNull(),
    entryDate: timestamp('entry_date', { withTimezone: true }).notNull().defaultNow(),
    description: text('description').notNull(),
    referenceType: text('reference_type'), // order | payment | stock_receipt | stock_adjustment | till | manual | reversal
    referenceId: uuid('reference_id'),
    status: text('status').notNull().default('posted'), // posted | reversed
    reversalOf: uuid('reversal_of').references((): any => journalEntries.id, { onDelete: 'set null' }),
    postedByUserId: uuid('posted_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    postedAt: timestamp('posted_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    uniqueIndex('journal_entries_hotel_number_uq').on(t.hotelId, t.entryNumber),
    index('journal_entries_hotel_date_idx').on(t.hotelId, t.entryDate)
  ]
);

export const journalLines = pgTable(
  'journal_lines',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    journalEntryId: uuid('journal_entry_id').notNull().references(() => journalEntries.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id').notNull().references(() => accounts.id),
    debit: numeric('debit', { precision: 14, scale: 2 }).notNull().default('0'),
    credit: numeric('credit', { precision: 14, scale: 2 }).notNull().default('0'),
    memo: text('memo'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [index('journal_lines_entry_idx').on(t.journalEntryId)]
);

export const approvalRequests = pgTable(
  'approval_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    requestType: text('request_type').notNull(), // journal_reversal | credit_sale | ...
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id'),
    amount: numeric('amount', { precision: 14, scale: 2 }),
    reason: text('reason').notNull(),
    status: text('status').notNull().default('pending'), // pending | approved | rejected
    requestedByUserId: uuid('requested_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    decidedByUserId: uuid('decided_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decisionNotes: text('decision_notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [index('approval_requests_hotel_status_idx').on(t.hotelId, t.status)]
);