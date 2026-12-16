# RevCRM — AI-powered CRM & sales management

**RevCRM** is a full-stack CRM for small sales teams. Sales reps manage leads, contacts, companies, deals and follow-up tasks; admins manage users and see the whole pipeline on a dashboard. An AI assistant (DeepSeek, called only from the backend) summarises a lead and drafts a follow-up email, and four built-in automation rules (switchable by an admin) create follow-up tasks at key moments, each exactly once.

Built as an internship project: NestJS + Prisma + PostgreSQL API, Next.js web app, automated unit and end-to-end tests.

## Contents

- [Features](#features) · [Tech stack](#tech-stack) · [Project structure](#project-structure)
- [Prerequisites](#prerequisites) · [Setup](#setup) · [Using Neon](#using-neon-hosted-postgres) · [Demo accounts](#demo-accounts)
- [Testing](#testing) · [API documentation](#api-documentation) · [Security](#security) · [Design decisions](#design-decisions)
- [Troubleshooting](#troubleshooting)
- More docs: [docs/ERD.md](docs/ERD.md) (database design) · [docs/DEMO.md](docs/DEMO.md) (demo script) · [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) (requirements checklist) · [docs/PLAN.md](docs/PLAN.md) (build plan) · [docs/openapi.json](docs/openapi.json) (exported OpenAPI spec)

## Features

- **Users & access:** cookie-based login, two roles (admin, sales rep), admin creates users, edits their name and role (Edit on the Users page; not your own role, and the last active admin cannot be demoted; records stay with the user) and activates/deactivates them (deactivation and role changes take effect immediately).
- **Leads:** create, edit, archive/restore, assign (admin); search by name, email, phone and company (typed or linked), filter by status/source/priority/owner, sort, server-side pagination; detail page with deals, tasks and an activity feed that also shows status changes (who moved the lead from which status to which, as quiet rows between the notes). Reps only see their own leads.
- **Companies & contacts:** shared directory with pagination and search (contacts: first, last or full name, email, phone, company; companies: name, website, industry), links between leads, contacts and companies; reps edit only what they created.
- **Deals:** linked to a lead, value in money, stage pipeline (New opportunity, In discussion, Proposal, Negotiation, Won, Lost) with a stage stepper, stage-change note, full stage history and `closedAt` handling.
- **Kanban board:** the Deals page has a Table / Board toggle (`?view=board`). One column per stage with count and total value; drag a card to another column (mouse or keyboard, Shift+Left/Right) or use the card's "Move to" menu. Dropping on Won / Lost asks for confirmation with an optional note. Open columns show the 50 most recently updated deals, Won / Lost only deals closed in the last 90 days (20 cards).
- **CSV export:** an "Export CSV" button on Leads, Deals (table view), Tasks, Contacts and Companies downloads exactly the rows the current filters show (max 5,000).
- **CSV import:** an "Import CSV" button next to the New button on Leads, Contacts and Companies. Pick or drop a `.csv` (or download the template); a dry run reports `N rows ready` or the problems per row and column (Row, Column, Problem), warnings for ignored columns and a preview. "Import N rows" is enabled only when there are no errors and writes everything in one transaction (all or nothing). Files exported by the app import back unchanged. Limits: 1,000 rows, 1 MB. API: `POST /api/{leads,contacts,companies}/import` with `{ csv, dryRun }`.
- **Lead scoring:** every lead has a 0-100 score (Hot / Warm / Cold) with a plain-sentence explanation (each factor and its points) built only from CRM data: status, priority, source, recent activity, open deals and overdue tasks. No AI, nothing stored. Shown as a dot and number in the Leads list and as a factor list on the lead detail. Leads also show a computed **next follow-up** (earliest pending task) and can be filtered by follow-up (overdue / due this week / none); the CSV export has a Next follow-up column.
- **Tasks & activities:** tasks with due dates (Upcoming / Overdue / All tabs, complete/cancel/reopen), notes/calls/emails/meetings logged on leads and deals.
- **Dashboard:** date-range filter (presets or custom), new leads, won value/count, win rate, lead status breakdown, open pipeline by stage, pending/overdue tasks, recent activity feed, per-rep table; admin sees everything, a rep sees only their own numbers.
- **Sales trend charts:** the dashboard has two hand-written SVG bar charts, Won revenue and New leads, bucketed per day (range up to 31 days), ISO week (up to 26 weeks) or month, following the date range and the rep filter. `GET /api/dashboard/trends` uses the same range parsing, workspace-time-zone days and role scoping as the summary; the sum of the won bars equals "Won in range". Hover or use the arrow keys for exact values; a hidden table gives screen readers every bucket.
- **Interface:** collapsible sidebar (button or `[`), list and detail side by side for leads, deals, contacts and companies (J/K to move, Enter to open, `/` to search), and a Ctrl/Cmd+K command palette to find any record, create one or jump to a page. Record pickers in the forms (lead, company, contact, deal) are search-as-you-type comboboxes, so they work with any number of records. Filters and pagination live in the URL, so reloads and shared links keep them.
- **AI assistant:** lead summary with suggested follow-ups, and an editable email draft (purpose/tone/instructions). Nothing is sent and no CRM record is changed by AI.
- **Automation:** four built-in rules, each firing **once per lead or deal**, in the same transaction as the change that triggers it, safe against duplicate and concurrent requests. Tasks are assigned to the record's owner (or the person acting, if there is no owner), have source `AUTOMATION` (shown with an "Automation" badge) and notify the assignee.
  - *First contact:* a lead is created (form or CSV import) -> task "First contact: {lead}", due in 1 day.
  - *Qualified follow-up:* a lead becomes Qualified -> task "Follow up with qualified lead: {lead}", due in 2 days.
  - *Proposal follow-up:* a deal moves to Proposal (or is created there) -> task "Follow up on proposal: {deal}", due in 3 days.
  - *Won kick-off:* a deal moves to Won (or is created Won) -> task "Kick-off: {deal}", due in 1 day.
  - Winning a deal always converts its lead (not a rule, it cannot be switched off): the lead is set to Converted with a note, in the deal's transaction, skipped if it is archived or already Converted. Moving the deal out of Won later does not un-convert the lead.
  - When a lead's owner changes, its open automatic tasks move to the new owner (manual, completed and cancelled tasks stay); the "lead assigned" notification says how many tasks came with it. Until a lead has an owner, its automatic tasks go to whoever created it.
- **Automations page (admin):** `/automations` lists the four rules with a plain sentence, an on/off switch, a "Due in N days" field (1-30) and how often each has run. Changes apply to new events only: turning a rule on does **not** create tasks for leads or deals that changed earlier. API: `GET /api/automation/rules` (any signed-in user), `PATCH /api/automation/rules/:key` (admin, `{ enabled?, dueInDays? }`).
- **In-app notifications:** a bell in the top bar with an unread count (polled every 60 s and on window focus) and a popover with the latest 10. Notified: the new owner of a lead assigned by someone else, the assignee of a task created/reassigned by someone else, a deal owner when someone else moves the deal's stage (from/to in the title), and the assignee of a task an automation rule created. You are never notified about your own actions. Click a row to mark it read and open the lead, deal or task list; "Mark all read" clears the rest. API: `GET /notifications`, `GET /notifications/unread-count`, `PATCH /notifications/:id/read`, `POST /notifications/read-all` (own notifications only; someone else's id is a 404).
- **Quality:** Swagger docs, 233 unit + 227 end-to-end + 10 browser tests, consistent error format, seed data.

## Tech stack

| Area | Technology |
|---|---|
| API | NestJS 10, TypeScript, class-validator / class-transformer, Passport JWT, bcryptjs, helmet, `@nestjs/throttler` |
| Database | PostgreSQL 14+, Prisma 5 (migrations + client) |
| Web | Next.js 16 (App Router), React 19, Tailwind CSS 4 |
| Icons | [Font Awesome Free](https://fontawesome.com) 7 (npm packages, individual icon imports, `@fortawesome/react-fontawesome`); setup recorded in [`.font-awesome.md`](.font-awesome.md) |
| AI | DeepSeek Chat Completions API (OpenAI-compatible) via `fetch`, behind an `AiProvider` interface |
| API docs | `@nestjs/swagger` (Swagger UI + OpenAPI JSON) |
| Tests | Jest, Supertest, ts-jest, Playwright |
| Tooling | npm workspaces monorepo, tsx (seed / scripts) |

## Project structure

```
RevCRM/
├── apps/
│   ├── api/                  NestJS REST API
│   │   ├── prisma/           schema.prisma, migrations/, seed.ts
│   │   ├── scripts/          export-openapi.ts
│   │   ├── src/
│   │   │   ├── auth/         login/logout/me, JWT strategy (cookie or Bearer)
│   │   │   ├── users/        admin user management
│   │   │   ├── leads/ companies/ contacts/ deals/ tasks/ activities/
│   │   │   ├── dashboard/    metrics + date-range handling
│   │   │   ├── ai/           AiProvider interface, DeepSeek provider, prompt/context builders, parsing
│   │   │   ├── automation/   the four rules, idempotency, rule settings (GET/PATCH)
│   │   │   ├── common/       guards, decorators, ownership helpers, exception filter, pagination DTO
│   │   │   ├── prisma/       PrismaService
│   │   │   └── setup.ts      helmet, global pipes/filters/CORS + Swagger config (shared with tests)
│   │   └── test/             end-to-end tests (Supertest against the crm_test database)
│   └── web/                  Next.js app
│       ├── app/              routes: login, (app)/dashboard, leads, companies, contacts, deals, tasks, users
│       ├── components/       ui/ (buttons, tables, modal...) and crm/ (forms, cards, AI card, stage control)
│       ├── lib/              API client, types, formatting, hooks
│       └── proxy.ts          redirect to /login when no session cookie
├── .font-awesome.md          Font Awesome setup (version, license, import pattern, icon conventions)
├── docs/                     ERD.md, DEMO.md, REQUIREMENTS.md, PLAN.md, openapi.json, erd.png
└── package.json              workspace scripts
```

Each API module follows the same layering: `*.controller.ts` (HTTP + DTOs + Swagger) -> `*.service.ts` (business rules, ownership) -> Prisma.

## Prerequisites

- Node.js 20+ (22 recommended) and npm 10
- PostgreSQL 14+ running locally **or** a hosted Postgres such as [Neon](https://neon.tech) (see [Using Neon](#using-neon-hosted-postgres))
- Optional: a DeepSeek API key (https://platform.deepseek.com) for the AI features. Everything else works without it.

## Setup

### 1. Clone and install

```bash
git clone https://github.com/mhhassaan/RevCRM.git
cd RevCRM
npm install
```

`npm install` also runs `prisma generate` (a `postinstall` script in `apps/api`), so the Prisma client is ready afterwards.

### 2. Environment files

Bash / macOS / Linux:

```bash
cp apps/api/.env.example apps/api/.env
cp apps/api/.env.test.example apps/api/.env.test
cp apps/web/.env.example apps/web/.env.local
```

PowerShell (Windows):

```powershell
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/api/.env.test.example apps/api/.env.test
Copy-Item apps/web/.env.example apps/web/.env.local
```

The `.env*` files are git-ignored; the `*.example` files contain placeholders only. Edit `DATABASE_URL` (and `JWT_SECRET`) if needed.

**API variables** (`apps/api/.env`)

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL` | yes | none | PostgreSQL connection string |
| `JWT_SECRET` | yes | none | Secret used to sign login tokens. Use a long random string. |
| `JWT_EXPIRES_IN` | no | `8h` | Token lifetime (the cookie lasts 8 h) |
| `PORT` | no | `4000` | API port |
| `APP_TIMEZONE` | no | empty | Zone that decides which calendar day a timestamp belongs to (dashboard ranges and trends, "due today", CSV export dates). Empty: each user's browser zone. Set to an IANA name (e.g. `Asia/Karachi`) to use one zone for everyone. An invalid name stops the API at startup. |
| `WEB_ORIGIN` | no | `http://localhost:3000` | Origin allowed by CORS |
| `DEEPSEEK_API_KEY` | no | empty | Enables AI endpoints. Empty -> they answer 503. |
| `DEEPSEEK_BASE_URL` | no | `https://api.deepseek.com` | AI provider base URL |
| `DEEPSEEK_MODEL` | no | `deepseek-chat` | AI model name |
| `AI_TIMEOUT_MS` | no | `20000` | Wait this long for the provider, then answer 504 |
| `THROTTLE_LIMIT` | no | `120` | General rate limit: requests per client IP per window, counted per route |
| `THROTTLE_TTL_MS` | no | `60000` | Length of the general rate-limit window (ms) |
| `THROTTLE_LOGIN_LIMIT` | no | `5` | Login attempts per minute per IP (brute-force protection) |
| `THROTTLE_AI_LIMIT` | no | `10` | AI requests per minute per IP, per AI endpoint (cost control) |
| `TRUST_PROXY` | no | `0` (`1` in the example file) | Number of reverse proxies in front of the API; the Next.js server counts as one, so the limiter sees the real browser IP |
| `SEED_ADMIN_EMAIL` | no | `admin@crm.local` | Email of the seeded admin |
| `SEED_ADMIN_PASSWORD` | no | `Admin123!` | Password of the seeded admin |

**Web variable** (`apps/web/.env.local`)

| Variable | Default | Purpose |
|---|---|---|
| `API_URL` | `http://localhost:4000` | Where the Next.js server forwards `/api/*` requests |

`apps/api/.env.test` (used only by e2e tests) has the same shape and must point at a **separate** database whose URL contains `crm_test`. It also raises all `THROTTLE_*` limits to 100000 so rate limiting never makes the other suites flaky.

### 3. Create the database

Local PostgreSQL (adjust user/password to your setup):

```bash
createdb -U postgres crm
createdb -U postgres crm_test      # for the e2e tests
createdb -U postgres crm_browser   # for the browser tests
```

or `psql -U postgres -c "CREATE DATABASE crm;"`. With Neon, the database already exists (create a second one or a branch for tests).

### 4. Apply migrations and seed

```bash
npm run db:deploy     # applies the existing migrations (prisma migrate deploy) - use this for setup
npm run db:seed       # loads synthetic demo data
```

- `npm run db:deploy` applies the committed migrations and never creates new ones. Use it for a fresh setup, CI and hosted databases.
- `npm run db:migrate` is `prisma migrate dev`: for developers who change `schema.prisma` and need a **new** migration generated (it may also reset the DB on drift).
- `npm run db:seed` **deletes all data in the database and recreates the demo data.** Never run it against a database with data you want to keep.

### 5. Run

Two terminals:

```bash
npm run dev:api       # API:     http://localhost:4000/api    Swagger: http://localhost:4000/api/docs
npm run dev:web       # Web app: http://localhost:3000
```

Open http://localhost:3000 and sign in with a [demo account](#demo-accounts). The browser talks only to the Next.js server, which proxies `/api/*` to the API, so the httpOnly cookie is same-origin and no CORS setup is needed.

Production-style build: `npm run build` (builds API and web). `npm run lint` type-checks the API and lints the web app.

### AI configuration

Put your key in `apps/api/.env` and restart the API:

```
DEEPSEEK_API_KEY="sk-..."
```

The key stays on the server and is never sent to the browser.

### Using Neon (hosted Postgres)

1. Copy the connection string from the Neon dashboard into `DATABASE_URL` and adjust it:
   - keep `sslmode=require`;
   - **remove** `channel_binding=require` (Prisma's engine does not support it);
   - add `connect_timeout=30` (a sleeping Neon compute needs a few seconds to wake up);
   - add `connection_limit=20` (the dashboard runs ~15 queries in parallel; Prisma's default pool is smaller and would serialise them).

   ```
   DATABASE_URL="postgresql://USER:PASSWORD@HOST/neondb?sslmode=require&connect_timeout=30&connection_limit=20"
   ```
2. Pooled (`-pooler` host) or direct host: both work with `npm run db:deploy`. If you see `prepared statement ... already exists` errors with the pooled URL, append `&pgbouncer=true`. The direct host is the safest choice for running migrations.
3. Use `npm run db:deploy`, **not** `db:migrate` (`migrate dev` needs a shadow database and can reset data).
4. Tests need their own database: create another Neon database/branch and put its URL in `apps/api/.env.test`. The name must contain `crm_test` (see [Testing](#testing)).

## Demo accounts

Synthetic data only; created by `npm run db:seed`.

| Role | Email | Password |
|---|---|---|
| Admin | `admin@crm.local` | `Admin123!` |
| Sales rep | `sara@crm.local` | `Sales123!` |
| Sales rep | `omar@crm.local` | `Sales123!` |

The seed contains 6 companies, 12 contacts, 30 leads in all statuses, 14 deals across all stages (some won in the last 60 days) with stage history, tasks (some overdue) and activity notes.

## Testing

```bash
npm test              # unit tests: 19 suites, 233 tests, no database needed
npm run test:e2e      # end-to-end tests: 14 suites, 227 tests, need PostgreSQL (crm_test)
npm run test:browser  # Playwright browser tests: 5 spec files, 10 tests, need PostgreSQL (crm_browser)
```

**Safety guard:** the e2e global setup resets the database named in `apps/api/.env.test` (`prisma migrate reset`). It refuses to run unless that `DATABASE_URL` contains `crm_test`, so it can never wipe your dev database. Test workers also load `.env.test` instead of `.env`.

**Unit tests** (services with a mocked Prisma, pure functions):

- Auth: password check, inactive users rejected, token contents.
- Users: password hashing, duplicate email (409), an admin cannot deactivate themselves, cannot change their own role, the last active admin cannot be demoted.
- Leads / tasks services: ownership scoping (404 for others' records), assignment rules (reps cannot assign to others, inactive/unknown users rejected), `completedAt` handling, overdue flag.
- Deal stage rules: allowed transitions, `closedAt` set / cleared.
- Dashboard: date-range resolution in the effective time zone (APP_TIMEZONE, else the browser's `X-Time-Zone`, else UTC), inclusive `to`, validation. Time zone helper (UTC, Asia/Karachi, Asia/Kolkata, Pacific/Kiritimati, America/New_York across both DST changes) and trend buckets as local days.
- AI: prompt context building (fields included, newest activities, truncation, "unknown" for missing data, **never email/phone**), response parsing/validation, DeepSeek provider with mocked `fetch` (missing key -> 503, timeout -> 504, non-2xx and garbage -> 502).
- CSV util (RFC 4180 quoting, injection prefix, BOM/CRLF, row cap), the CSV parser and import normalisation (headers, aliases, enums, formula guard, row limits) and the pure board assembly.
- Automation: transition detection for all four rules (only into Qualified / Proposal / Won), assignee choice, due days, a disabled rule writes no run row, duplicate event creates nothing, the Won kick-off rule only creates its task (lead conversion lives in the deal logic); the rule definitions and defaults.

**End-to-end tests** (full Nest app + Supertest + real PostgreSQL):

- Auth & users: login/logout/me, cookie and Bearer auth, wrong password, deactivated user locked out on the next request, admin-only routes (403), validation errors.
- Ownership: a rep gets **404** for another rep's leads/deals/tasks/AI calls; companies/contacts edit rule (403 for non-creators); admin sees everything.
- Validation: unknown fields rejected, bad UUIDs, bad enums, negative deal value, invalid pagination -> consistent 400 body.
- Leads, companies, contacts: CRUD, search (each searched field finds the record; a rep only finds their own leads; the CSV export honours the search), filters, sorting, pagination metadata, archive/restore.
- Deals / tasks / activities: stage changes with history and `closedAt`, reopen, task upcoming/overdue/all views, completing sets `completedAt`, a task must link a lead, deal or contact.
- Dashboard: exact numbers for admin and rep, date range moving won value, inclusive end date, owner filter, foreign `ownerId` ignored.
- AI (provider mocked): shapes of summary/draft, options reach the prompt, 404 on foreign lead, 504 timeout, 502 provider error / invalid output, no email/phone in the prompt, no CRM record changed.
- Automation (`ai-automation.e2e-spec.ts`): one AUTOMATION task when a lead is qualified, once per lead even after Qualified -> Contacted -> Qualified, event replay creates nothing, **two concurrent requests create exactly one task and one run row**, created-as-Qualified, unowned lead.
- Lead status history (`lead-status-history.e2e-spec.ts`): a row on create and on every real status change (not on a same-status PATCH), the Won conversion, CSV import, newest first with the author's name on the lead detail, 404 for another rep, no effect on the lead score or the activity list.
- Task reassignment (`lead-task-reassignment.e2e-spec.ts`): assigning an unassigned lead moves its pending automatic tasks to the new owner (manual, completed and unassigned-again cases stay), the notification body mentions the count.
- Automation rules (`automation-rules.e2e-spec.ts`): every rule fires once (repeat transitions and replays create nothing), due date follows `dueInDays`, a **disabled rule creates nothing and leaves no run row** so re-enabling fires on the next new event (no back-fill), **Won converts the lead and writes the note in the deal's transaction even when the kick-off rule is off**, and the whole thing rolls back if anything after it fails, owner/actor assignment and notifications, `GET`/`PATCH /api/automation/rules` shape, run counts, validation, 401/403/404. The rule settings table is configuration: specs never wipe it and restore the defaults afterwards.

- Board and export (`kanban-export.e2e-spec.ts`): 6 columns in pipeline order, counts/totals, rep scope, Won/Lost only last 90 days, archived excluded, card caps, a PATCH stage move shows on the board; CSV content type, filename, BOM, header row, row count equals the filtered list, rep export excludes others' leads, filters, formula-injection prefix, overdue tasks view, 401.
- Time zone (`timezone.e2e-spec.ts`, mostly with `APP_TIMEZONE=Asia/Karachi`): without APP_TIMEZONE the `X-Time-Zone` header decides the days (and an invalid header falls back to UTC), APP_TIMEZONE overrides the header, `/auth/me` exposes the zone and its source, a lead created at 21:30Z counts on the next local day, local midnight edges for leads and won/lost deals, "due today" boundaries, trend sums equal the summary for day/week/month buckets, CSV dates use the local day while the date-only expected close does not shift.
- Security (`security.e2e-spec.ts`): helmet headers present and `X-Powered-By` absent, Swagger UI still served; login blocked after 5 attempts with the standard 429 body and `Retry-After` (even the correct password is refused while blocked), clients counted separately by IP, AI endpoints blocked after their limit without calling the provider, general limit on other routes. This suite lowers the limits for its own app and restores them afterwards.

**Browser tests** (Playwright 1.63, `apps/web/e2e/`): a small suite for the main journey, driving a real Chromium through the built web app, the built API and a fake OpenAI-compatible AI server (port 4555), so the whole path browser -> API -> database -> provider is exercised.

- `auth.spec.ts`: logged-out visit to `/dashboard` redirects to `/login`, a wrong password shows "Invalid email or password", login lands on the dashboard, logout returns to `/login` and the session is gone.
- `lead-to-won.spec.ts` (serial, as the rep Sara): create a lead (listed, score card, First contact task), set Qualified (follow-up task) and log a call, create a deal, move it to Proposal (follow-up task) and Won through the stage menu with the confirmation dialog (kick-off task), the lead is now Converted and its Activity tab shows the status changes.
- `search-select.spec.ts` (serial, as Sara): the record pickers (search as you type, arrow keys, Enter, Escape closes the list before the dialog): create a deal choosing the lead through the combobox, create a task choosing a lead.
- `ownership.spec.ts`: Sara opening Omar's lead by URL gets "This lead does not exist or you do not have access to it", has no Users or Automations in the sidebar, and `/users` shows the admin-only message.
- `ai-summary.spec.ts`: Generate summary shows the fake provider's text and follow-ups.
- `auth.setup.ts` logs in once through the form and stores the session for the rep journeys.

How to run: `npm run test:browser`. It **rebuilds** the API and the web app first (`scripts/test-browser.mjs`), because the Next rewrite of `/api/*` is baked in at build time and the web app must be built with `API_URL=http://localhost:4100`. That overwrites `apps/web/.next`, so run `npm run build` again before a normal `npm run start`. Playwright then starts the fake AI server (4555), the API (4100) and the web app (3100), resets and seeds the database and runs the tests. Needs PostgreSQL and a Chromium (`npx playwright install chromium`, or set `PW_CHROMIUM_PATH` to an existing binary).

The suite uses its own database, **`crm_browser`** (`createdb -U postgres crm_browser`). The default URL is `postgresql://postgres:postgres@localhost:5432/crm_browser?schema=public`; set `BROWSER_DATABASE_URL` to use another one. `apps/web/e2e/support/start-api.mjs` refuses to run unless the URL contains `crm_browser`, then runs `prisma migrate reset --force` (which seeds), so every run starts from the known seed data and never touches `crm` or `crm_test`. Records the tests create have a timestamp in their names. Failures keep a trace and a screenshot in `apps/web/test-results/`.

No test calls the real DeepSeek API. The rest of the web UI is verified manually (see [docs/DEMO.md](docs/DEMO.md)) and by type-check, lint and production build.

## API documentation

- Swagger UI: **http://localhost:4000/api/docs** (OpenAPI JSON at `/api/docs-json`).
- Static copy of the spec: [`docs/openapi.json`](docs/openapi.json). Regenerate with `npm run openapi:export` (builds the API, boots the app without listening or touching the database, writes the file).
- Authentication: `POST /api/auth/login` sets the httpOnly `access_token` cookie (Swagger UI then works because it is same-origin), or send the token as `Authorization: Bearer <token>`.

| Group | Endpoints (prefix `/api`) |
|---|---|
| auth | `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| users (admin) | `GET/POST /users`, `PATCH /users/:id`, `PATCH /users/:id/status`, `GET /users/options` (any user) |
| leads | `GET/POST /leads`, `GET /leads/export` (CSV), `POST /leads/import`, `GET/PATCH /leads/:id`, `POST /leads/:id/archive`, `/restore` |
| companies | `GET/POST /companies`, `GET /companies/export` (CSV), `POST /companies/import`, `GET/PATCH /companies/:id`, `POST .../archive`, `/restore` |
| contacts | `GET/POST /contacts`, `GET /contacts/export` (CSV), `POST /contacts/import`, `GET/PATCH /contacts/:id`, `POST .../archive`, `/restore` |
| deals | `GET/POST /deals`, `GET /deals/board` (Kanban), `GET /deals/export` (CSV), `GET/PATCH /deals/:id`, `PATCH /deals/:id/stage`, `POST .../archive`, `/restore` |
| tasks | `GET/POST /tasks`, `GET /tasks/export` (CSV), `PATCH /tasks/:id` |
| activities | `GET/POST /activities` |
| dashboard | `GET /dashboard/summary?from&to&ownerId` |
| ai | `POST /ai/leads/:id/summary`, `POST /ai/leads/:id/email-draft` |

List endpoints return `{ "data": [...], "meta": { "page", "pageSize", "total", "totalPages" } }` and accept `page`, `pageSize` (max 100), `sortBy`, `sortOrder` and resource filters.

**Error format** (all errors):

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "message": ["value must not be less than 0"],
  "path": "/api/deals",
  "timestamp": "2026-01-15T10:00:00.000Z"
}
```

`message` is a string for most errors and a list of strings for validation errors.

## Security

**API (NestJS).**

- **Security headers:** [`helmet`](https://helmetjs.github.io/) is applied in `configureApp()` (`apps/api/src/setup.ts`), so the e2e tests run with it too. It sets a Content-Security-Policy, `X-Content-Type-Options: nosniff`, `X-Frame-Options`, `Strict-Transport-Security`, `Referrer-Policy` and more, and removes `X-Powered-By`. Its default CSP is compatible with Swagger UI at `/api/docs` (checked in a real browser).
- **Rate limiting:** `@nestjs/throttler` with a global guard, keyed by client IP. Over the limit the API answers **429** with the standard error body (`{ statusCode: 429, error: "Too Many Requests", message, path, timestamp }`) and a `Retry-After` header (seconds); the web login form shows the API message.

  | Scope | Default | Variable |
  |---|---|---|
  | Every route (counted per route and client) | 120 per minute | `THROTTLE_LIMIT`, `THROTTLE_TTL_MS` |
  | `POST /api/auth/login` | 5 per minute | `THROTTLE_LOGIN_LIMIT` |
  | `POST /api/ai/leads/:id/summary` and `/email-draft` | 10 per minute each | `THROTTLE_AI_LIMIT` |

  The guard runs before authentication, so password guessing is counted even though every attempt fails with 401. IP is a good enough identity for this local app; with real users you would also key the AI limit by user id. Because the browser reaches the API through the Next.js rewrite, set `TRUST_PROXY=1` (the example file does) so the limiter sees the browser's IP from `X-Forwarded-For` instead of treating everybody as `127.0.0.1`. Leave it at `0` when the API is directly exposed, otherwise clients could spoof the header and dodge the limits. Counters are in memory, which is fine for one process; use a shared store (e.g. Redis) when running several instances.
- **Passwords and sessions:** passwords are hashed with bcrypt (cost 10) and never returned by the API. The JWT lives in an **httpOnly, sameSite=lax cookie** (`secure` in production), so scripts in the page cannot read it. The user is reloaded on every request, so deactivation is immediate.
- **Authorization:** a global JWT guard plus a role guard cover every route except login/logout; ownership is enforced in the services (foreign records answer 404). `ValidationPipe` with `whitelist` + `forbidNonWhitelisted` blocks mass-assignment, and errors never contain stack traces. CORS only allows `WEB_ORIGIN`.

**Web (Next.js).** `apps/web/next.config.ts` sends `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY` and a `Permissions-Policy` that disables camera, microphone and geolocation on every route, and turns off the `X-Powered-By` header. There is deliberately **no Content-Security-Policy** on the web app: Next.js injects inline bootstrap scripts, so a CSP that does not break the app needs per-request nonces (every page rendered dynamically) or `unsafe-inline`, which would give little protection. React escapes all rendered text and the app never uses `dangerouslySetInnerHTML`, and the auth token is httpOnly, which covers the main XSS risks. A nonce-based CSP is the next hardening step.

## Design decisions

**Modular monolith and layering.** One NestJS app, one module per business area. Controllers only deal with HTTP (DTO validation, Swagger); services hold business rules and ownership checks; only services touch Prisma. This keeps rules in one testable place and means a controller can change without touching the rules.

**Authentication.** Login verifies a bcrypt hash and sets a JWT in an **httpOnly, sameSite=lax cookie**, so JavaScript in the page can never read the token (XSS cannot steal it). Next.js rewrites `/api/*` to the API, so the browser sees one origin: no CORS, and the cookie is first-party. The JWT strategy also accepts `Authorization: Bearer` (Swagger, tests). On **every request the user is reloaded from the database**, so deactivating a user or changing a role takes effect immediately instead of when the token expires. `proxy.ts` in the web app only redirects to `/login`; the API is the real gatekeeper.

**Roles and ownership.** Roles are `ADMIN` and `SALES_REP`. Ownership is enforced in services (via an `ownerScope` helper that adds `ownerId = me` to queries for reps), not in the UI. A rep asking for someone else's lead/deal/task gets **404, not 403**, so the API never reveals that the record exists. Companies and contacts are a shared directory: anyone can read, a rep can edit only records they created (`createdById`), admin can edit all.

**Soft delete.** "Delete" sets `archivedAt`. Archived rows are hidden by default (`includeArchived=true` shows them) and can be restored; history, activities and deals are never orphaned. Foreign keys are `RESTRICT`, so hard deletes cannot corrupt data either.

**Deal stage history and `closedAt`.** Moving a deal updates the stage, writes a `DealStageHistory` row, sets or clears `closedAt` (set for Won/Lost, cleared on reopen) and optionally adds a note activity, all in **one database transaction**; the history can never disagree with the deal. Creating a deal writes the first history row (from = null).

**Lead score is computed, not stored.** `scoreLead()` (`apps/api/src/leads/lead-score.ts`) is a pure function, so the score can never be stale and there is no column or backfill. Weights: status New 10 / Contacted 20 / Qualified 30 / Converted 35; priority High 15 / Medium 8 / Low 0; source Referral 10 / Website 6 / Social media 4 / Other 2; +4 per activity in the last 14 days (max +16); an open deal +10, +5 more when open deals total $25,000 or more; -5 per overdue pending task (max -15); -10 with no activity for 30+ days on a lead older than 30 days. Clamped to 0-100 (the best possible lead scores 91); Lost leads are 0 with the single factor "Lead is lost". Hot >= 70, Warm >= 40, else Cold. The list loads the page's signals with relation `_count` and small nested selects in the same query (a constant number of queries, never one per row) and returns only `{ value, band }`; the detail reuses the activities, deals and tasks it already loads and returns the factors. Because it is computed on read, the score is not sortable or filterable server-side. The follow-up filter uses the lead's pending tasks and lives in the shared `buildWhere`, so the CSV export honours it.

**Kanban board reuses the stage endpoint.** `GET /deals/board` is read-only (one `groupBy` for counts/values plus one `findMany` per column, sent in parallel). Moving a card calls the existing `PATCH /deals/:id/stage`, so stage history, `closedAt` and the note activity stay in one transaction in one place; the board only updates the UI optimistically and rolls back (with an error message) if the API refuses. Won / Lost columns cover only the last 90 days so the board stays about the current pipeline; their count and value describe exactly that window, and open columns count every open deal even when only 50 cards are shown.

**CSV import: same rules as the forms, all or nothing.** Each row is turned into the create DTO (`CreateLeadDto` / `CreateContactDto` / `CreateCompanyDto`) and validated with class-validator, so the import and the forms cannot disagree; errors are reported per spreadsheet row (header = row 1) and column. Headers are case-insensitive, accept the export's headers plus a few aliases, unknown columns only warn, and the export-only columns (Created, Archived, Next follow-up, Contacts) are ignored (rows come in as active records). Values accept labels or enum codes (`Social media` / `SOCIAL_MEDIA`) and the export's leading `'` formula guard is removed. Leads: `Company` links an existing company by name (case-insensitive), otherwise stays free text; `Owner` is an email or name, empty means the importer, only admins can assign others or leave a lead `Unassigned`. Contacts need an existing company; duplicate emails (leads, contacts) or names (companies, also against existing ones) in the file are row errors. Commit re-validates, then writes in one transaction; leads go through the same `createInTx` as `POST /leads`, so Qualified rows get their follow-up task exactly once. The text is sent as JSON, so the three import routes get a 2 MB body limit (everything else keeps Nest's 100 kb); the 1 MB text and 1,000 row limits are enforced with a 400. Money columns are not handled because none of these entities has one. A failed commit returns 400 with the report in a `report` field of the error body.

**CSV export: shared filters, safe cells.** Each list service builds its Prisma `where` (ownership scope included) and `orderBy` in one method used by both the list and the export, so a file can never contain rows the list would not show (a rep exports only what they can see). Files are UTF-8 with BOM (Excel), CRLF lines, RFC 4180 quoting, readable labels, ISO dates and money with 2 decimals, capped at 5,000 rows (`X-Export-Truncated: true` when cut). Text cells starting with `=`, `+`, `-`, `@`, tab or CR get a leading `'` (OWASP CSV-injection guidance), because lead names, notes and similar fields are user-entered and would otherwise run as formulas in Excel; numbers are untouched. Side effect: a phone like `+1555...` is exported as `'+1555...`.

**Dashboard metrics.** Two kinds of numbers: *range-based* (new leads, won value/count, lost count, win rate, completed tasks use the selected dates) and *snapshots* (lead status counts, open pipeline, pending/overdue tasks describe "now" and ignore the range), because "what is in the pipeline" is only meaningful today while "what did we win" is about a period. "Days" are local days of the effective time zone with `to` inclusive: a range starts at local midnight of `from` and ends at local midnight after `to`, "due today" uses the same day, and CSV exports print dates in that zone. Timestamps are still stored in UTC and the browser still shows them in its own zone; only the question "which day is this" uses the effective zone, so a lead created at 02:30 in Karachi on 5 March is counted on 5 March, not 4 March. The effective zone is `APP_TIMEZONE` when set, otherwise the browser's zone, which the web app sends with every call in an `X-Time-Zone` header (validated; invalid or missing means UTC, e.g. for Swagger or curl). The header is read by a middleware into `AsyncLocalStorage`, so services ask `getAppTimeZone()` without passing the request around. By default it just works for every user; a business that needs everyone's dashboards and exports to agree (monthly targets, commission) sets `APP_TIMEZONE` once, the same trade-off CRMs such as Salesforce make with a company time zone. Date-only values (a deal's expected close date) are plain calendar days and are never shifted. Everything is computed with database aggregates (`count`, `groupBy`, `aggregate`), never by loading rows into Node; archived leads/deals are excluded.

**AI.** The API key lives only on the server and the call goes through an `AiProvider` interface (DeepSeek implementation), so it is swappable and mockable in tests. *Data minimisation:* only name, company, status, priority, source, notes, a few recent activity notes, deals and open tasks are sent; **never email or phone**. The prompt tells the model to use only the given facts and to say "unknown" instead of inventing details (anti-hallucination). Email drafts are requested as JSON and validated. Error mapping: no key -> **503**, timeout -> **504**, provider error or unusable output -> **502** (the provider's response body is never echoed). AI output is returned to the UI only: it never writes CRM records and never sends email; the user edits and copies the draft.

**Automation: a small fixed set of rules, not a rule builder.** Four built-in rules (first contact, Qualified follow-up, Proposal follow-up, Won kick-off) are code, because each needs its own logic (and the rules differ in what they react to) and a generic builder would be a lot of surface to get right and test. What an admin can change is stored: `AutomationRule` has one row per rule key with `enabled` and `dueInDays` (a `CHECK` keeps it between 1 and 30). Names and descriptions live in code. The migration inserts the four rows (all on), so a fresh deploy needs no seeding; a missing row counts as "enabled, default days". Every rule runs inside the transaction of the change that triggers it (lead create/update, deal create/stage change), so the change, the task and the notification are saved together or not at all. Idempotency comes from the database: `AutomationRun` has `UNIQUE (rule, entityId)` and the service inserts with `INSERT ... ON CONFLICT DO NOTHING` (`createMany({ skipDuplicates: true })`). One affected row means "I own this event, create the task"; zero rows means "already handled". It is once per lead or deal: moving a lead away from Qualified and back creates no second task. A plain `INSERT` would also be unique-safe, but on conflict Postgres **aborts the whole transaction**, which would roll back the user's change; `ON CONFLICT DO NOTHING` avoids that, and concurrent requests cannot both win. A **disabled rule returns before touching `AutomationRun`**, so it leaves no trace and is not "used up": enabling it later fires on the next new event, and it never back-fills events that happened while it was off (stated on the page). **Winning a deal converting its lead is not a rule.** It is part of the deal stage logic (`convertLeadOnWin` in `deals.service.ts`), because "won deal means converted lead" should hold even when an admin turns the kick-off rule off; the rule is only the task. It runs in the deal's transaction on every transition into Won (stage change or created Won), writes `Converted` directly (so converting can never fire the lead rules), skips an archived or already Converted lead, and is not undone when the deal moves back out of Won.

**Lead status history, not just an activity note.** `LeadStatusHistory` mirrors `DealStageHistory`: a row on creation (`fromStatus` null) and on every real status change, in the same transaction as the change, including the Won -> Converted conversion (changed by the person who won the deal). The lead detail returns it as `statusHistory` and the Activity tab shows it as quiet rows between the notes. It is deliberately a separate table, not `Activity`: the lead score counts activities as engagement and a status change is not engagement. Existing leads get no back-filled rows.

**Automatic tasks follow the lead.** An admin creating an unassigned lead gets the First contact task (someone has to own it). When the lead is later assigned, its pending `AUTOMATION` tasks move to the new owner in the same transaction; manual tasks are never touched and nothing moves when a lead is unassigned. The lead form says so while Owner is Unassigned.

**Search covers what people type.** Lead search matches name, email, phone, the typed company name and the linked company's name; contacts match first, last and full name (each word of the term must match the first or last name, in any order), email, phone and company name; companies match name, website and industry. It lives in the shared `buildWhere` of each service, so ownership scoping and the CSV export follow automatically. It uses `ILIKE '%term%'`, which no btree index serves; at this app's scale that is a sequential scan of a small table. Past tens of thousands of rows the next step would be `pg_trgm` GIN indexes.

**Record pickers search the server.** The deal, task, contact and lead forms use `SearchSelect`, an ARIA combobox that queries the list endpoint (`search`, 20 rows, 200 ms debounce) instead of loading the first 100 records, so a rep with 500 leads can still pick the 300th. Reps only get what the list endpoints already allow them to see.

**Role changes.** An admin can edit a user's role in the Users page. An admin cannot change their own role (400) and the last active admin cannot be demoted (409), so the system always has an admin. A role change takes effect on the user's next request (the user is reloaded every time) and does not touch their leads, deals or tasks: a demoted admin keeps whatever they own, and a promoted rep keeps their own records.

**Performance.** Prisma's `relationJoins` preview loads relations in one JOINed query instead of one query per relation; list endpoints run the page query and the count concurrently with `Promise.all` (not in a transaction); detail endpoints do a single lookup that doubles as the ownership check. Measured with 250 ms simulated database latency, a heavy page went from 4.8 s to 1.0 s.

**Validation and errors.** A global `ValidationPipe` with `whitelist` and `forbidNonWhitelisted` rejects unknown fields (no mass-assignment) and transforms types; route ids are validated with `ParseUUIDPipe`. One exception filter produces the same body for every error, maps Prisma errors (`P2025` -> 404, `P2002` -> 409, `P2003` -> 400), and turns unknown errors into a generic 500 with **no stack trace** in the response.

**Notifications.** `NotificationsService` writes each notification with the caller's transaction client, in the same transaction as the change that causes it, so a rolled-back change leaves nothing behind and the automation notifies only when its idempotency row was actually inserted (one per run). Links are nullable FKs (`leadId`/`dealId`/`taskId`) with cascade, so they keep referential integrity; records are archived, never deleted, so links do not dangle. A lead notification fires when the owner changes (not on every edit). Polling instead of websockets keeps the API stateless. There is no retention policy: read notifications stay forever (a cleanup job for old read rows would be the next step).

**Trend charts.** Buckets are computed in PostgreSQL (`date_trunc` on the timestamps converted from UTC to the effective zone with `AT TIME ZONE`, two parameterised `$queryRaw` queries for the whole range), then merged into a zero-filled list so every bucket exists. Edge buckets are clipped to the selected range, and ranges needing more than 400 buckets are rejected. No chart library: two small SVG components keep the bundle small and match the UI.

**Money.** Deal values are `Decimal(12,2)` in PostgreSQL (no floating-point rounding errors) with a `CHECK (value >= 0)`; the API converts them to numbers for JSON.

## Optional features not implemented

None: every optional improvement from the brief is done (Kanban board, CSV export and import, notifications, lead scoring, trend charts, more automation rules).

## Troubleshooting

| Symptom | Fix |
|---|---|
| `P1001: Can't reach database server` | Postgres not running, wrong host/port in `DATABASE_URL`, port 5432 blocked by a firewall/VPN, or a Neon compute that is waking up (retry; keep `connect_timeout=30`). |
| `@prisma/client did not initialize yet` | The client was not generated. Run `npm install` again or `npm exec -w apps/api -- prisma generate`. |
| `EADDRINUSE` / port already in use | Change `PORT` in `apps/api/.env` (and `API_URL` in `apps/web/.env.local`), or stop the other process. For the web app: `npm run dev -w apps/web -- -p 3001` (and set `WEB_ORIGIN` accordingly). |
| e2e: "Refusing to run e2e tests: DATABASE_URL must point at the crm_test database" | `apps/api/.env.test` must exist and its `DATABASE_URL` must contain `crm_test`. |
| Login works in Swagger/curl but not in the browser | The browser must use the Next.js URL (http://localhost:3000), not the API port, so `/api` is proxied and the cookie is same-origin. |
| AI buttons show "AI assistant is not configured" | Set `DEEPSEEK_API_KEY` in `apps/api/.env` and restart the API. |
| The API stops at startup with `Invalid APP_TIMEZONE` | Use an IANA name such as `Asia/Karachi` or `UTC` (not `PKT` or `UTC+5`). |
| Dashboard counts a late-night record on the wrong day | Check the computer's time zone (days follow the browser), or set `APP_TIMEZONE` in `apps/api/.env` to fix one zone for everyone and restart the API. |
| Prisma `prepared statement` errors on Neon | Add `&pgbouncer=true` to the pooled URL, or use the direct host. |
