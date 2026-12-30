# Project Progress — HMS

## Phase 1 — Foundation (COMPLETE)
- [x] Backend auth, tenant isolation, sessions, permissions, audit, settings
- [x] React/Vite/Tailwind/PWA shell, login, layout, permission-aware nav

## Phase 2 — Employees, Departments, Roles & Permissions (COMPLETE)
- [x] DB: employees.position, departments.description
- [x] API: departments, roles/permissions, employees + accounts + password reset
- [x] Web: Employees & Departments page, Roles & Permissions page, Audit filters

## Phase 3 — Inventory (implemented, pending verification)
- [x] DB: units, unit_conversions, product_categories, stock_locations, suppliers, products, stock_receipts(+items), stock_transfers(+items), stock_adjustments(+items), stock_counts(+items), recipes(+items), stock_balances, stock_movements
- [x] Seed: starter units (PCS/BTL/CRATE/CARTON/LTR/ML/KG/G/BUNCH/PKT) and locations (Bar Store, Main Kitchen, Restaurant Store, General Store)
- [x] API: setup CRUD (units, conversions, categories, locations, suppliers), products CRUD + detail, recipes CRUD, balances, low-stock, movements, receipts, transfers, adjustments/breakages, stocktake create/update/submit/post
- [x] Weighted-average stock valuation and append-only movement ledger
- [x] Web: Products, Stock & Receiving, Operations (transfers/adjustments/stocktake), Recipes, Setup
- [ ] Local verification pending

## Next phases
4 POS/Kitchen · 5 Cashier/Till · 6 Accounting (double-entry + approvals) ·
7 Accommodation · 8 Payroll (no PAYE/NSSF) · 9 Events · 10 Dashboard/Reports · 11 Offline/Deploy · 12 SaaS

## Confirmed business rules
- No VAT / EFRIS. No PAYE / NSSF. Payroll = simple salary payment.
- Till sheet = physical cash only (account 1000). Loans never on till sheets (account 1005 Cash – Office).
- Revenue + COGS recognized at order served in Phase 4; receipts/adjustments record costs now, GL posting happens in Phase 6.