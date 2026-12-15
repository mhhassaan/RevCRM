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

## Features so far

- **Auth & users** (Phase 1): cookie JWT login, admin / sales rep roles, admin user management.
- **Leads** (Phase 2): list with debounced search, status / source / priority / owner filters, sortable columns, server pagination and a "show archived" toggle (all kept in the URL); detail page with related deals, tasks and activities; create, edit, assign (admin) and archive / restore. Reps only ever see their own leads.
- **Companies & contacts** (Phase 2): shared directory with search, pagination, detail pages showing related records (leads/deals are limited to what the user owns); reps can edit only records they created.
- **Deals** (Phase 3): list with search, stage / owner filters, sortable columns, pagination and archive toggle; detail page with a stage stepper (confirmation + optional note), stage history timeline, tasks and activity feed. Every stage change (and the deal's creation) writes a history row in the same transaction; `closedAt` is set on WON/LOST and cleared on reopen. Reps only see and create deals on their own leads.
- **Tasks** (Phase 3): Upcoming / Overdue / All tabs (overdue rows highlighted), status and assignee filters, complete / cancel / reopen / edit, and a "New task" dialog linked to a lead, deal or contact. Reps only see tasks assigned to them.
- **Activities** (Phase 3): notes, calls, emails and meetings on leads and deals, with an "Add note" form; interactive Deals / Tasks / Activity sections on the lead page and "Add task" on the contact page.
- **Dashboard** (Phase 4): `GET /api/dashboard/summary?from&to&ownerId` computes everything with database aggregates (archived leads/deals excluded). Admins see the overall view (optionally filtered to one rep); reps see only their own numbers. Date presets (7 / 30 / 90 days, this month, custom; UTC days, `to` inclusive) live in the URL. *In the selected range*: new leads, won value / count, lost count, win rate, completed tasks. *Current snapshot*: lead totals and status breakdown, open pipeline (count, value, by stage), pending / overdue tasks. Includes a per-rep summary table; cards and bars link to the filtered Leads / Deals / Tasks lists.
- **AI assistant** (Phase 5): on the lead page, "Generate summary" (summary + follow-up ideas, regenerate) and "Draft email" (purpose / tone / instructions; editable subject and body, copy to clipboard, optional "Save as activity"). Calls go through the API (`POST /api/ai/leads/:id/summary` and `/email-draft`) to DeepSeek; only name, company, status, priority, source, notes, recent activity, deals and open tasks are sent, never email or phone. AI output never changes CRM records and emails are never sent. Errors: 503 not configured, 504 timeout, 502 provider error / invalid response.
- **Automation** (Phase 5): when a lead becomes Qualified (edit or created as Qualified) a follow-up task is created once per lead, in the same transaction, guarded by a unique `AutomationRun` row (duplicate events create nothing). Such tasks show an "Automation" badge.
- Swagger docs for every endpoint at `/api/docs`.

## AI configuration

The AI features use the DeepSeek API. Get a key at https://platform.deepseek.com and put it in `apps/api/.env`:

```
DEEPSEEK_API_KEY="sk-..."
# optional: DEEPSEEK_BASE_URL, DEEPSEEK_MODEL (deepseek-chat), AI_TIMEOUT_MS (20000)
```

Restart the API. The key stays on the server and is never sent to the browser. The rest of the app works without a key; the AI endpoints then answer 503 "AI assistant is not configured".
