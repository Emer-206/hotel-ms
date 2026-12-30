import {
  pgTable, uuid, text, numeric, timestamp, uniqueIndex, index
} from 'drizzle-orm/pg-core';
import { hotels } from './tenant';
import { employees, users } from './security';

export const payrollRuns = pgTable(
  'payroll_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hotelId: uuid('hotel_id').notNull().references(() => hotels.id, { onDelete: 'cascade' }),
    runNumber: text('run_number').notNull(),
    periodLabel: text('period_label').notNull(),
    description: text('description'),
    status: text('status').notNull().default('draft'), // draft | posted
    baseTotal: numeric('base_total', { precision: 14, scale: 2 }).notNull().default('0'),
    allowancesTotal: numeric('allowances_total', { precision: 14, scale: 2 }).notNull().default('0'),
    deductionsTotal: numeric('deductions_total', { precision: 14, scale: 2 }).notNull().default('0'),
    netTotal: numeric('net_total', { precision: 14, scale: 2 }).notNull().default('0'),
    postedByUserId: uuid('posted_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    postedAt: timestamp('posted_at', { withTimezone: true }),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    uniqueIndex('payroll_runs_hotel_number_uq').on(t.hotelId, t.runNumber),
    index('payroll_runs_hotel_status_idx').on(t.hotelId, t.status)
  ]
);

export const payrollItems = pgTable(
  'payroll_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    payrollRunId: uuid('payroll_run_id').notNull().references(() => payrollRuns.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id').notNull().references(() => employees.id),
    baseSalary: numeric('base_salary', { precision: 14, scale: 2 }).notNull().default('0'),
    allowancesTotal: numeric('allowances_total', { precision: 14, scale: 2 }).notNull().default('0'),
    deductionsTotal: numeric('deductions_total', { precision: 14, scale: 2 }).notNull().default('0'),
    netPay: numeric('net_pay', { precision: 14, scale: 2 }).notNull().default('0'),
    paymentMethod: text('payment_method').notNull().default('bank'), // bank | cash_office
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    uniqueIndex('payroll_items_run_emp_uq').on(t.payrollRunId, t.employeeId),
    index('payroll_items_run_idx').on(t.payrollRunId)
  ]
);

export const payrollItemLines = pgTable('payroll_item_lines', {
  id: uuid('id').primaryKey().defaultRandom(),
  itemId: uuid('item_id').notNull().references(() => payrollItems.id, { onDelete: 'cascade' }),
  lineType: text('line_type').notNull(), // allowance | deduction
  description: text('description').notNull(),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull()
});