# ERD — Phase 1a (implemented)

All business tables carry hotel_id unless noted. UUID PKs. timestamptz defaults now().

## tenant.ts
hotels(id, code UNIQUE, name, status default 'active', created_at, updated_at)
hotel_settings(hotel_id PK→hotels, currency_code default 'UGX', timezone default 'Africa/Kampala', phone, email, address, receipt_footer, settings jsonb default {}, updated_at)
departments(id, hotel_id→hotels, code, name, is_active, created_at) UNIQUE(hotel_id, code)

## security.ts
users(id, hotel_id→hotels, email, password_hash, is_active, must_change_password, last_login_at, created_at, updated_at) UNIQUE(hotel_id, email); INDEX(email)
employees(id, hotel_id→hotels, user_id UNIQUE→users, employee_number, first_name, last_name, phone, department_id→departments, status, hired_at, created_at, updated_at) UNIQUE(hotel_id, employee_number)
roles(id, hotel_id→hotels, code, name, description, is_system, created_at) UNIQUE(hotel_id, code)
permissions(code PK, module, description)          -- global catalog
role_permissions(role_id→roles, permission_code→permissions) PK(role_id, permission_code)
user_roles(user_id→users, role_id→roles) PK(user_id, role_id)
sessions(id, hotel_id, user_id, token_hash UNIQUE, expires_at, created_at, revoked_at, ip, user_agent)
audit_logs(id, hotel_id NULLABLE, user_id NULLABLE, action, entity_type, entity_id, before jsonb, after jsonb, meta jsonb, ip, user_agent, created_at)

## Future phases (planned entity groups)
Inventory: products, product_categories, units, unit_conversions, stock_locations, stock_balances, stock_movements, stock_receipts, suppliers, purchase_orders, purchase_order_items, stock_transfers, stock_counts, stock_adjustments, recipes, recipe_items
POS: restaurant_tables, menu_categories, menu_items, orders, order_items, order_status_history, kitchen_tickets, payments, payment_allocations
Accounting: accounts, accounting_periods, journal_entries, journal_lines, till_sessions, till_transactions, account_transfers, expenses, debtors, debtor_payments, loans, loan_repayments, payroll_records
Accommodation: buildings, floors, room_categories, rooms, guests, reservations, reservation_rooms, guest_folios, guest_charges, check_ins, check_outs
Events: venues, event_bookings, event_services, event_payments, event_expenses
System: notifications, approval_requests, approval_actions, receipt_records, file_records, synchronization_records, system_settings, credit_thresholds

## Invariants to enforce from Phase 6 onward
- journal_lines: SUM(debit) = SUM(credit) per journal_entry_id inside a DB transaction.
- journal_entries are never deleted; reversals create a new entry with reversal_of.
- Financial tables are append-only (no physical delete of posted records).
- UNIQUE(hotel_id, receipt_number), (hotel_id, order_number), (hotel_id, reservation_number).
- stock_movements append-only; stock_balances derived from movements.