# HMS Architecture — Phase 1

## Status
- Phase 1a: backend foundation (this drop) — tenant, auth, sessions, permissions, audit, settings, migrations, seed.
- Phase 1b: React + Vite + TS + PWA shell (login, layout, permission-aware navigation) — next.
- `packages/accounting` (double-entry posting engine) is built in Phase 6 with the accounting schema and unit tests.

## Repo layout
- apps/api — Cloudflare Worker (Hono), reads DATABASE_URL in dev; HYPERDRIVE binding supported as fallback for prod.
- apps/web — React/Vite/PWA (Phase 1b).
- packages/db — Drizzle schema, migrations, dev seed, db factory.
- packages/shared — constants, permission codes, role templates, Zod schemas.
- docs — architecture, ERD, posting rules, assumptions.

## Stack (verified against local toolchain)
Node 24.21, npm 12.2, PostgreSQL 19.0, Wrangler 4.148.
API: Hono, Zod, @hono/zod-validator, Drizzle ORM (node-postgres), pg, bcryptjs.
DB: PostgreSQL local for dev; managed PG via Hyperdrive in production (Phase 11).

## API conventions
- Base path /api. Errors: `{ "error": "..." }`. No stack traces to clients.
- Session cookie: `hms_session` (HttpOnly, SameSite=Lax, Secure in prod). 7-day TTL.
- CORS: only WEB_ORIGIN with credentials.

## Auth & permissions
- Passwords: bcryptjs, cost 10.
- Session token: 32 random bytes (base64url); DB stores SHA-256 hash only.
- Each protected request: cookie → session row (not revoked, not expired) → user active + hotel active → role codes + permission codes.
- Server-side `requirePermission(code)` on every protected route. UI hiding is cosmetic only.
- Outstanding decision (Phase 11): Cloudflare Workers Free has a 10 ms CPU limit which bcrypt may exceed. Options: Workers Paid ($5) or WebCrypto PBKDF2 tuned to budget. Local dev unaffected.

## Tenant isolation rules (non-negotiable)
1. hotelId always comes from the authenticated session — never from body/query/params.
2. Every business query filters by hotelId (directly or through a hotel-owned parent).
3. Cross-tenant identifiers are treated as 404.
4. Audit logs record hotelId + userId for sensitive actions.

## Audit
audit_logs stores action, entity, before/after JSON, ip, user agent, hotelId, userId.
Phase 1a writes: auth.login, auth.login_failed, auth.logout, settings.update.

## Local commands
- npm install (root)
- npm run db:generate → drizzle-kit generate (SQL into packages/db/migrations)
- npm run db:migrate → drizzle-kit migrate
- npm run db:seed → creates hotel RIO, settings, departments, permissions, roles, admin user
- npm run dev:api → wrangler dev on :8787
- npm test → shared unit tests