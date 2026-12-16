# RevCRM build plan & architecture decisions

This file is the single source of truth for how the project is built. Every phase follows it.

## Workflow
- Each phase lives on its own branch `phase-N-<name>`, branched from `main`.
- A phase is merged into `main` (with `--no-ff`) only when it builds, its tests pass and its features work.
- Small, meaningful commits inside each phase (conventional style: `feat(leads): ...`, `test(auth): ...`).

## Phases
| Phase | Branch | Scope | Status |
|---|---|---|---|
| 1 | `phase-1-foundation` | Monorepo, NestJS API skeleton, full Prisma schema + migration, seed, auth (JWT cookie), roles, ownership helper, admin user management, Next.js skeleton (login, protected layout, users page), tests | Done |
| 2 | `phase-2-leads-companies-contacts` | Leads (CRUD, search, filters, pagination, archive), companies, contacts — API + UI + tests | Done |
| 3 | `phase-3-deals-tasks-activities` | Deals + stage history, tasks (upcoming/overdue), activity notes — API + UI + tests | Done |
| 4 | `phase-4-dashboard` | Dashboard metrics with date filter, admin vs rep scope — API + UI + tests | Done |
| 5 | `phase-5-ai-automation` | AI lead summary + email draft (backend provider, mocked in tests), "Lead Qualified → follow-up task" automation with DB-backed idempotency | Done |
| 6 | `phase-6-docs-polish` | README, ERD, Swagger review, `.env.example`, demo script, cleanup | Done |
| perf | `perf-db-round-trips` | Prisma `relationJoins`, concurrent list + count, fewer duplicate lookups (heavy page 4.8 s -> 1.0 s at 250 ms DB latency) | Done |

## Stack
- **Monorepo:** npm workspaces — `apps/api`, `apps/web`.
- **API:** NestJS + TypeScript, Prisma ORM, PostgreSQL, `class-validator`/`class-transformer`, `@nestjs/swagger` (served at `/api/docs`), `@nestjs/jwt` + `passport-jwt`, `bcryptjs` (cost 10), Jest + Supertest.
- **Web:** Next.js (App Router) + TypeScript + Tailwind CSS. No heavy component library; small in-house components.
- **AI:** DeepSeek Chat Completions API (OpenAI-compatible, `https://api.deepseek.com/chat/completions`, model `deepseek-chat`) via `fetch` behind an `AiProvider` interface (easy to mock / swap).

## API conventions
- Global prefix `/api`. REST resources: `/api/auth`, `/api/users`, `/api/leads`, `/api/companies`, `/api/contacts`, `/api/deals`, `/api/tasks`, `/api/activities`, `/api/dashboard`, `/api/ai`.
- Layering: **controller** (HTTP, DTOs, Swagger) → **service** (business rules, ownership checks) → **Prisma** (data access). No Prisma calls in controllers.
- Global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.
- Global exception filter → consistent error body:
  `{ "statusCode": 400, "error": "Bad Request", "message": "..." | ["..."], "path": "/api/leads", "timestamp": "..." }`.
  Prisma `P2025` → 404, `P2002` → 409, `P2003` → 400. Unknown errors → 500 with generic message; never leak stack traces.
- IDs are UUIDs; route params validated with `ParseUUIDPipe` (invalid id → 400).
- List endpoints return `{ data: T[], meta: { page, pageSize, total, totalPages } }`. Query: `page` (default 1), `pageSize` (default 20, max 100), `sortBy` (whitelisted), `sortOrder` (`asc|desc`), plus filters.
- Archive = set `archivedAt` (soft delete). Archived rows hidden by default; `includeArchived=true` to show.

## Auth & access
- `POST /api/auth/login` → verifies bcrypt hash, rejects inactive users, sets **httpOnly** cookie `access_token` (JWT, 8h, `sameSite=lax`) and returns the user. `POST /api/auth/logout` clears it. `GET /api/auth/me`.
- JWT strategy reads the token from the cookie **or** `Authorization: Bearer` (for Swagger/tests). On every request the user is re-loaded; inactive → 401.
- Next.js rewrites `/api/*` → API (`API_URL`), so the browser talks same-origin and the cookie just works. `proxy.ts` (Next 16's name for middleware) redirects to `/login` when the cookie is missing; the API is still the real gatekeeper.
- Roles: `ADMIN`, `SALES_REP`. `@Roles()` decorator + `RolesGuard`.
- **Ownership rules (enforced in services):**
  - Leads / deals: rep sees & edits only records where `ownerId = me`. Admin sees all and can (re)assign owner. A rep creating a record becomes its owner; a rep cannot set another owner.
  - Tasks: rep sees tasks where `assigneeId = me`; admin sees all and can assign anyone.
  - Activities: visible if the parent lead/deal is visible.
  - Companies / contacts: shared directory — every signed-in user can read; rep edits only records they created (`createdById`); admin edits all.
  - Accessing another rep's record returns **404** (does not reveal existence).
- Admin user management: create sales users, activate/deactivate (an admin cannot deactivate themselves).

## Data model (Prisma)
Enums: `Role { ADMIN SALES_REP }`, `LeadStatus { NEW CONTACTED QUALIFIED CONVERTED LOST }`, `Priority { LOW MEDIUM HIGH }`, `LeadSource { WEBSITE REFERRAL SOCIAL_MEDIA OTHER }`, `DealStage { NEW_OPPORTUNITY IN_DISCUSSION PROPOSAL NEGOTIATION WON LOST }`, `TaskStatus { PENDING COMPLETED CANCELLED }`, `ActivityType { NOTE CALL EMAIL MEETING }`, `TaskSource { MANUAL AUTOMATION }`.

- **User**: id, email (unique, lower-cased), name, passwordHash, role, isActive (default true), createdAt, updatedAt.
- **Company**: id, name, website?, industry?, createdById → User, timestamps, archivedAt?. Index name.
- **Contact**: id, firstName, lastName, email?, phone?, jobTitle?, companyId? → Company, createdById → User, timestamps, archivedAt?. Index email, lastName, companyId.
- **Lead**: id, name, email?, phone?, companyName? (free text as captured), companyId? → Company, contactId? → Contact, source, status (default NEW), priority (default MEDIUM), ownerId? → User, notes?, archivedAt?, timestamps. Indexes: status, source, ownerId, email, name.
- **Deal**: id, title, value Decimal(12,2) (>= 0), expectedCloseDate?, stage (default NEW_OPPORTUNITY), leadId → Lead (required), companyId?, contactId?, ownerId → User, closedAt? (set when stage becomes WON/LOST, cleared if reopened), archivedAt?, timestamps. Indexes: stage, ownerId, leadId, closedAt.
- **DealStageHistory**: id, dealId → Deal (cascade), fromStage?, toStage, changedById → User, changedAt. Written in the **same transaction** as the stage change (and on creation with fromStage = null).
- **Task**: id, title, description?, dueDate, status (default PENDING), completedAt?, assigneeId → User, createdById? → User (null when automation), source (default MANUAL), leadId?, contactId?, dealId?, timestamps. Indexes: (assigneeId, status, dueDate). DB CHECK: at least one of leadId/contactId/dealId is set.
- **Activity**: id, type (default NOTE), body, leadId?, dealId?, authorId → User, createdAt. DB CHECK: leadId or dealId is set. Indexes leadId, dealId.
- **AutomationRun**: id, rule (string), entityId (uuid), taskId?, createdAt. **@@unique([rule, entityId])** — this is the idempotency guard: the run row and the task are inserted in one transaction, so a duplicate event hits the unique constraint and creates nothing.
- Money is stored as `Decimal(12,2)`; API returns it as a number.
- FKs use `onDelete: Restrict` except history and notification rows (cascade) and optional actor links (set null). Raw-SQL CHECK constraints live in the migration.

## Automation (Phase 5)
Rule `LEAD_QUALIFIED_FOLLOW_UP`: when a lead's status changes to `QUALIFIED` (from anything else, or a lead is created as `QUALIFIED`), create a task "Follow up with qualified lead: <name>" due in 2 days, assigned to the lead owner (or the acting user if unowned), `createdById = null`, `source = AUTOMATION`, linked to the lead.
- **Once per lead:** the rule fires the first time a lead becomes Qualified. Moving it away and back to Qualified later does not create another task.
- **Same transaction:** `AutomationService.onLeadStatusChanged(tx, ...)` is called inside the lead create/update transaction, so the status change and the task are saved together or not at all.
- **Idempotency:** first `AutomationRun {rule, entityId: leadId}` is inserted with `createMany({ skipDuplicates: true })` (`INSERT ... ON CONFLICT DO NOTHING`). A plain insert that violated the unique key would abort the whole Postgres transaction (including the lead update); ON CONFLICT does not. `count === 0` means "already processed" and nothing else happens; `count === 1` means this call owns the event, so it creates the task and stores `taskId` on the run. Concurrent duplicate requests cannot both get `count === 1`.
- `AutomationService.processLeadQualified(leadId, actorId)` replays the event (used by tests).

## AI (Phase 5)
- `POST /api/ai/leads/:id/summary` and `POST /api/ai/leads/:id/email-draft` (body: optional `purpose` INTRO|FOLLOW_UP|PROPOSAL|CHECK_IN, `tone` FRIENDLY|PROFESSIONAL|CONCISE, `instructions` max 500). Ownership-checked like the lead.
- Only minimal context is sent: lead name, company, status, priority, source, notes, recent activity notes, deal titles/stages/values. **No email address or phone number** is sent.
- Prompt instructs: use only given facts, say "unknown" rather than invent. Email draft requested as JSON `{subject, body}`; response validated, invalid/empty → 502 with a clear message. 20s timeout → 504. Missing `DEEPSEEK_API_KEY` → 503; provider non-2xx / network error → 502 "AI provider error" (provider body never echoed).
- AI output is returned to the UI only; it never writes to CRM records. The user edits the draft and copies it.

## Env vars
API: `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `PORT` (4000), `WEB_ORIGIN`, `DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL`, `DEEPSEEK_MODEL`, `AI_TIMEOUT_MS`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `THROTTLE_LIMIT`, `THROTTLE_TTL_MS`, `THROTTLE_LOGIN_LIMIT`, `THROTTLE_AI_LIMIT`, `TRUST_PROXY`.
Web: `API_URL` (http://localhost:4000).
Tests use `DATABASE_URL` pointed at a separate `crm_test` database (`apps/api/.env.test`).

## Seed data (synthetic only)
Admin `admin@crm.local` / `Admin123!`, reps `sara@crm.local`, `omar@crm.local` / `Sales123!`. ~6 companies, ~12 contacts, ~30 leads across statuses/sources/owners, ~12 deals across stages (some WON with closedAt in the last 60 days), stage history, tasks (some overdue, some upcoming), activity notes. Seed is idempotent (wipes and recreates in dev).
