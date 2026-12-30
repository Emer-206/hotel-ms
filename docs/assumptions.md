# Assumptions (v1) — confirm or change before Phase 6

1. No VAT; no EFRIS. tax_rate fields reserved, default 0.
2. No automatic service charge.
3. Revenue + COGS recognized at order SERVED. Payments before served → Customer Deposits (liability).
4. Waiters may record "collected"; cashier confirms handover before cash enters the till.
5. Credit approvals: Manager ≤ UGX 200,000; Director unlimited (credit_thresholds table in Phase 6).
6. No PAYE / NSSF deductions. Payroll = salary + manual allowances/deductions lines only.
7. Single currency per hotel (UGX default). currency_code stored on hotel_settings.
8. Flat nightly room rate with per-category override. Seasonal rules deferred (Phase 7+).
9. Production Postgres target: Neon (Phase 11). Local dev uses native PostgreSQL 19.
10. Hotel domain/email not yet available — all receipt/contact info lives in hotel_settings.
11. Till sheet is physical cash only. Account 1005 Cash – Office exists for non-till physical cash (e.g. cash loans).
12. Session TTL 7 days for v1 (revisit for shared front-desk PCs).