# AI-Powered CRM & Sales Management App

Full-stack CRM (NestJS + Prisma + PostgreSQL + Next.js). See `docs/PLAN.md` for the build plan. Setup instructions are added as phases land.

## Getting started (Phase 1)

Requirements: Node 22, npm 10, PostgreSQL 16 running locally with databases `crm` (dev) and `crm_test` (tests).

```bash
# 1. Install all workspaces
npm install

# 2. Configure env (placeholders only; edit values if your Postgres differs)
cp apps/api/.env.example apps/api/.env
cp apps/api/.env.test.example apps/api/.env.test
cp apps/web/.env.example apps/web/.env.local

# 3. Create tables and load the synthetic demo data
npm run db:migrate          # prisma migrate dev (applies migrations to `crm`)
npm run db:seed             # admin@crm.local / Admin123!, sara@crm.local + omar@crm.local / Sales123!

# 4. Run (two terminals)
npm run dev:api             # http://localhost:4000/api  (Swagger: /api/docs)
npm run dev:web             # http://localhost:3000

# 5. Tests (API)
npm test                    # unit tests
npm run test:e2e            # integration tests against `crm_test` (resets that DB first)

# Production-style build of both apps
npm run build
```

Sign in at http://localhost:3000/login. The browser only talks to the Next server; `/api/*` is proxied to the API (`API_URL`), so the httpOnly auth cookie is same-origin.
