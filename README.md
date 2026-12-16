# RevCRM — AI-powered CRM & sales management

RevCRM is a full-stack CRM for small sales teams. Sales reps work their leads, contacts, companies, deals and follow-up tasks, and admins manage users and see the whole pipeline. An AI assistant (DeepSeek, called only from the backend) summarises leads and drafts follow-up emails. Built-in automation rules create follow-up tasks at the key moments.

Built as an internship project with a NestJS + Prisma + PostgreSQL API, a Next.js web app, and unit, end-to-end and browser tests.

| Docs | |
|---|---|
| [docs/product-guide.html](docs/product-guide.html) | The product page by page: every button, what it does, how the data flows (with screenshots) |
| [docs/technical-report.html](docs/technical-report.html) | How it was built: phases, decisions, database, tests, issues faced |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Design decisions and security, with the reasoning |
| [docs/TESTING.md](docs/TESTING.md) | What every test suite covers and how to run it |
| [docs/ERD.md](docs/ERD.md) | Database design ([diagram](docs/erd.png)) |
| [docs/DEMO.md](docs/DEMO.md) | Step-by-step demo script |
| [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) | The brief's requirements, checked off |
| [docs/openapi.json](docs/openapi.json) | Exported OpenAPI spec |

The two HTML documents are self-contained. GitHub shows them as source, so download them and open them in a browser.

## Contents

[Features](#features) · [Tech stack](#tech-stack) · [Getting started](#getting-started) · [Demo accounts](#demo-accounts) · [Testing](#testing) · [API](#api) · [Design in brief](#design-in-brief) · [Project structure](#project-structure) · [Troubleshooting](#troubleshooting)

## Features

| Area | What it does |
|---|---|
| Users and roles | Cookie login. Admins create users, edit names and roles, and activate or deactivate accounts; changes apply on the next request. Admins reset passwords and everyone can change their own; a reset signs that user out everywhere. |
| Leads | Search, filter, sort and paginate. Detail page with deals, tasks, and an activity feed that includes status changes. Reps see only their own leads. |
| Companies and contacts | A shared directory. Reps edit only the records they created. |
| Deals | Six-stage pipeline with stage history and close dates, plus a Kanban board you can drag cards on (mouse or keyboard). |
| Lead scoring | 0-100 score (Hot / Warm / Cold) computed from CRM data, with the reasons listed. Each lead also shows its next follow-up date. |
| Tasks and activities | Upcoming / Overdue / All views. Notes, calls, emails and meetings logged on leads and deals. |
| Dashboard | Date-range metrics, won revenue and new-lead trend charts, and a per-rep table. Admins see everyone; reps see their own numbers. |
| AI assistant | Lead summary with suggested next steps, and an editable email draft. AI never sends email and never changes records. |
| Automation | Four rules create a task once per lead or deal: first contact, Qualified follow-up, Proposal follow-up, Won kick-off. Admins switch them on or off and set due days. Winning a deal always converts its lead. |
| Notifications | In-app bell for assignments, stage moves by others, and automatic tasks. |
| CSV | Export any list as it is filtered. Import leads, contacts and companies with a dry run first, then all rows in one transaction or none. |
| Interface | Command palette (Ctrl/Cmd+K), list and detail side by side with keyboard navigation, search-as-you-type record pickers, filters kept in the URL. |

Every optional item in the brief is implemented.

## Tech stack

| Area | Technology |
|---|---|
| API | NestJS 10, TypeScript, class-validator, Passport JWT, bcryptjs, helmet, `@nestjs/throttler` |
| Database | PostgreSQL 14+, Prisma 5 |
| Web | Next.js 16 (App Router), React 19, Tailwind CSS 4, Font Awesome 7 ([setup](.font-awesome.md)) |
| AI | DeepSeek Chat Completions API behind an `AiProvider` interface |
| Tests | Jest, Supertest, Playwright |
| Tooling | npm workspaces monorepo, Swagger, tsx |

## Getting started

You need Node.js 20+ (22 recommended) with npm 10, and PostgreSQL 14+, either local or hosted on [Neon](#using-neon). A DeepSeek API key is optional; without one, everything except the AI features works.

**1. Install**

```bash
git clone https://github.com/mhhassaan/RevCRM.git
cd RevCRM
npm install
```

**2. Create the env files** (on Windows, use `Copy-Item` in place of `cp`)

```bash
cp apps/api/.env.example apps/api/.env
cp apps/api/.env.test.example apps/api/.env.test
cp apps/web/.env.example apps/web/.env.local
```

Then set `JWT_SECRET` in `apps/api/.env` to a fresh value, made with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. The API will not start with the placeholder or a secret shorter than 24 characters.

**3. Create the databases** (`crm_test` and `crm_browser` are only needed for the tests)

```bash
createdb -U postgres crm
createdb -U postgres crm_test
createdb -U postgres crm_browser
```

**4. Migrate and seed**

```bash
npm run db:deploy
npm run db:seed
```

`db:seed` **wipes the database** and loads the demo data. `db:migrate` is only for creating new migrations after you change `schema.prisma`.

**5. Run** (in two terminals)

```bash
npm run dev:api
```

```bash
npm run dev:web
```

Open http://localhost:3000. The API is at http://localhost:4000/api and Swagger is at http://localhost:4000/api/docs. `npm run build` makes a production build, and `npm run lint` checks both apps.

### Configuration

`apps/api/.env`:

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | required | PostgreSQL connection string |
| `JWT_SECRET` | required | Random string used to sign logins, at least 24 characters. The API refuses to start with the `.env.example` placeholder. |
| `JWT_EXPIRES_IN` | `8h` | Session length |
| `PORT` | `4000` | API port |
| `WEB_ORIGIN` | `http://localhost:3000` | Origin allowed by CORS |
| `APP_TIMEZONE` | empty | Which zone decides "which day" (dashboard, due today, CSV dates). Empty means each user's browser zone; an IANA name such as `Asia/Karachi` sets one zone for everyone. |
| `DEEPSEEK_API_KEY` | empty | Turns on the AI features (they answer 503 without it) |
| `DEEPSEEK_BASE_URL`, `DEEPSEEK_MODEL` | `https://api.deepseek.com`, `deepseek-chat` | AI provider and model |
| `AI_TIMEOUT_MS` | `20000` | Give up on the provider after this long (504) |
| `THROTTLE_LIMIT`, `THROTTLE_TTL_MS` | `120`, `60000` | General rate limit per IP and route |
| `THROTTLE_LOGIN_LIMIT` | `5` | Login attempts per minute per IP |
| `THROTTLE_AI_LIMIT` | `10` | AI calls per minute per IP |
| `TRUST_PROXY` | `0` (`1` in the example) | Proxies in front of the API; the Next.js server counts as one |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | `admin@crm.local`, `Admin123!` | Seeded admin login |

`apps/web/.env.local` has one variable, `API_URL` (default `http://localhost:4000`), which is where Next.js forwards `/api/*`. `apps/api/.env.test` must point at a database whose name contains `crm_test`.

The browser only talks to the Next.js server, which proxies `/api/*` to the API. The login cookie is therefore same-origin, and the DeepSeek key never leaves the server.

### Using Neon

Paste the Neon connection string into `DATABASE_URL` and change it like this:
- keep `sslmode=require`
- remove `channel_binding=require`, which Prisma does not support
- add `connect_timeout=30&connection_limit=20`

```
DATABASE_URL="postgresql://USER:PASSWORD@HOST/neondb?sslmode=require&connect_timeout=30&connection_limit=20"
```

Use `npm run db:deploy`, never `db:migrate`. If the pooled host gives `prepared statement` errors, add `&pgbouncer=true` or use the direct host. The tests need their own Neon database or branch, with `crm_test` in its name.

## Demo accounts

These are created by `npm run db:seed`. All the data is made up.

| Role | Email | Password |
|---|---|---|
| Admin | `admin@crm.local` | `Admin123!` |
| Sales rep | `sara@crm.local` | `Sales123!` |
| Sales rep | `omar@crm.local` | `Sales123!` |

The seed contains 6 companies, 12 contacts, 30 leads, 14 deals across every stage, and tasks (some overdue) and notes.

## Testing

| Command | Tests | Needs |
|---|---|---|
| `npm test` | 333 unit tests (25 suites) | nothing |
| `npm run test:e2e` | 339 end-to-end tests (20 suites) | PostgreSQL, `crm_test` |
| `npm run test:browser` | 13 Playwright tests (7 specs) | PostgreSQL, `crm_browser`, Chromium |

The e2e and browser suites reset their own database and refuse to run against any other. `test:browser` rebuilds the web app for its test ports, so run `npm run build` again afterwards. No test calls the real DeepSeek API; a fake server stands in for it. [docs/TESTING.md](docs/TESTING.md) lists what every suite covers.

## API

Swagger UI is at http://localhost:4000/api/docs, and a static copy of the spec is in [`docs/openapi.json`](docs/openapi.json) (regenerate it with `npm run openapi:export`). To authenticate, `POST /api/auth/login` sets an httpOnly cookie; you can also send `Authorization: Bearer <token>`.

| Group | Endpoints (prefix `/api`) |
|---|---|
| auth | `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/change-password` |
| users (admin) | `GET/POST /users`, `PATCH /users/:id`, `PATCH /users/:id/status`, `PATCH /users/:id/password`, `GET /users/options` (any user) |
| leads, companies, contacts | `GET/POST /{resource}`, `GET /{resource}/export`, `POST /{resource}/import`, `GET/PATCH /{resource}/:id`, `POST /{resource}/:id/archive`, `/restore` |
| deals | `GET/POST /deals`, `GET /deals/board`, `GET /deals/export`, `GET/PATCH /deals/:id`, `PATCH /deals/:id/stage`, `POST /deals/:id/archive`, `/restore` |
| tasks, activities | `GET/POST /tasks`, `GET /tasks/export`, `PATCH /tasks/:id`, `GET/POST /activities` |
| dashboard | `GET /dashboard/summary`, `GET /dashboard/trends` |
| ai | `POST /ai/leads/:id/summary`, `POST /ai/leads/:id/email-draft` |
| automation | `GET /automation/rules`, `PATCH /automation/rules/:key` (admin) |
| notifications | `GET /notifications`, `GET /notifications/unread-count`, `PATCH /notifications/:id/read`, `POST /notifications/read-all` |

Lists return `{ data, meta: { page, pageSize, total, totalPages } }`. Every error has the same shape:

```json
{ "statusCode": 400, "error": "Bad Request", "message": ["value must not be less than 0"], "path": "/api/deals", "timestamp": "2026-01-15T10:00:00.000Z" }
```

## Design in brief

These are the key decisions. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains each one.

- **Layering:** one NestJS module per area. Controllers handle HTTP, services hold the rules, and only services touch Prisma.
- **Auth:** a JWT in an httpOnly cookie, behind a same-origin Next.js proxy. The user is reloaded on every request, so deactivation, role changes and password resets apply at once.
- **Ownership:** enforced in the services. A rep asking for another rep's record gets 404, not 403, so the API never reveals that it exists. Reassigning a lead moves its open deals and automatic tasks to the new owner.
- **Archive, not delete:** records get an `archivedAt` and can be restored. Archived leads and deals are read-only, and archiving a lead archives its open deals with it. Foreign keys are `RESTRICT`, except history and notification rows, which cascade from their record.
- **History in the same transaction:** deal stage changes and lead status changes write their history rows in the same transaction as the change.
- **Automation:** rules are code; their on/off switch and due days are stored. A unique `(rule, entityId)` row with `ON CONFLICT DO NOTHING` makes each rule fire once, even under concurrent requests.
- **AI:** the key stays on the server, and email and phone are never sent to the model. Errors map to 503 (no key), 504 (timeout) and 502 (bad output).
- **Time zones:** timestamps are stored in UTC and shown in the browser's zone. "Which day" follows `APP_TIMEZONE`, or the browser's zone if that is unset.
- **Lead score:** computed on read, so it is never stale.
- **CSV:** imports use the same rules as the forms and run all or nothing. Exports use the list filters and guard against formula injection.
- **Security:** helmet headers, rate limits on login and AI calls, bcrypt passwords, whitelist validation, and no stack traces in responses.
- **Money:** `Decimal(12,2)` with a `CHECK (value >= 0)`.

## Project structure

```
RevCRM/
├── apps/
│   ├── api/                  NestJS REST API
│   │   ├── prisma/           schema, migrations, seed
│   │   ├── src/              one folder per module (auth, users, leads, deals, ai, automation, ...)
│   │   └── test/             end-to-end tests
│   └── web/                  Next.js app
│       ├── app/              routes
│       ├── components/       ui/ and crm/ components
│       ├── lib/              API client, types, formatting
│       └── e2e/              Playwright browser tests
├── docs/                     product guide, technical report, architecture, testing, ERD, demo, OpenAPI
└── package.json              workspace scripts
```

## Troubleshooting

| Symptom | Fix |
|---|---|
| `P1001: Can't reach database server` | Postgres is not running, `DATABASE_URL` is wrong, or a Neon compute is waking up (retry). |
| `@prisma/client did not initialize yet` | Run `npm install` again. |
| Port already in use | Change `PORT` (and `API_URL`), or run the web app with `npm run dev -w apps/web -- -p 3001`. |
| e2e refuses to run | `apps/api/.env.test` must exist, and its `DATABASE_URL` must contain `crm_test`. |
| Login works in Swagger but not in the browser | Use http://localhost:3000, not the API port. |
| "AI assistant is not configured" | Set `DEEPSEEK_API_KEY` and restart the API. |
| `JWT_SECRET is still the placeholder` (or `too short`, `not set`) at startup | Put a real secret in `apps/api/.env`: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. |
| `Invalid APP_TIMEZONE` at startup | Use an IANA name such as `Asia/Karachi`, not `PKT`. |
| Prisma `prepared statement` errors on Neon | Add `&pgbouncer=true`, or use the direct host. |
