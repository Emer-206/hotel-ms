# HMS — Multi-tenant Hotel Management System

First tenant: Rio Suites & Hotel (UGX, Uganda).

## Quick start (local)
1. Copy `packages/db/.env.example` to `packages/db/.env` and set DATABASE_URL + seed admin creds.
2. Copy `apps/api/.dev.vars.example` to `apps/api/.dev.vars` and set DATABASE_URL.
3. `npm install`
4. `npm run db:generate` then `npm run db:migrate` then `npm run db:seed`
5. `npm run dev:api` (http://localhost:8787/health)
6. Phase 1b: `npm run dev:web` (http://localhost:5173)

See `docs/` for architecture, ERD, posting rules and assumptions.