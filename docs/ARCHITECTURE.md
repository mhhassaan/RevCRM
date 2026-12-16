# Architecture and design decisions

Why RevCRM is built the way it is. The [README](../README.md) has the short version.

## Security

### API (NestJS)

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

### Web (Next.js)

`apps/web/next.config.ts` sends `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY` and a `Permissions-Policy` that disables camera, microphone and geolocation on every route, and turns off the `X-Powered-By` header. There is deliberately **no Content-Security-Policy** on the web app: Next.js injects inline bootstrap scripts, so a CSP that does not break the app needs per-request nonces (every page rendered dynamically) or `unsafe-inline`, which would give little protection. React escapes all rendered text and the app never uses `dangerouslySetInnerHTML`, and the auth token is httpOnly, which covers the main XSS risks. A nonce-based CSP is the next hardening step.

## Design decisions

### Modular monolith and layering

One NestJS app, one module per business area. Controllers only deal with HTTP (DTO validation, Swagger); services hold business rules and ownership checks; only services touch Prisma. This keeps rules in one testable place and means a controller can change without touching the rules.

### Authentication

Login verifies a bcrypt hash and sets a JWT in an **httpOnly, sameSite=lax cookie**, so JavaScript in the page can never read the token (XSS cannot steal it). Next.js rewrites `/api/*` to the API, so the browser sees one origin: no CORS, and the cookie is first-party. The JWT strategy also accepts `Authorization: Bearer` (Swagger, tests). On **every request the user is reloaded from the database**, so deactivating a user or changing a role takes effect immediately instead of when the token expires. `proxy.ts` in the web app only redirects to `/login`; the API is the real gatekeeper.

### Roles and ownership

Roles are `ADMIN` and `SALES_REP`. Ownership is enforced in services (via an `ownerScope` helper that adds `ownerId = me` to queries for reps), not in the UI. A rep asking for someone else's lead/deal/task gets **404, not 403**, so the API never reveals that the record exists. Companies and contacts are a shared directory: anyone can read, a rep can edit only records they created (`createdById`), admin can edit all.

### Soft delete

"Delete" sets `archivedAt`. Archived rows are hidden by default (`includeArchived=true` shows them) and can be restored; history, activities and deals are never orphaned. Foreign keys are `RESTRICT` (so hard deletes of referenced records cannot corrupt data), except the history and notification rows, which cascade from the record they describe (`DealStageHistory`, `LeadStatusHistory`, `Notification`).

### Deal stage history and `closedAt`

Moving a deal updates the stage, writes a `DealStageHistory` row, sets or clears `closedAt` (set for Won/Lost, cleared on reopen) and optionally adds a note activity, all in **one database transaction**; the history can never disagree with the deal. Creating a deal writes the first history row (from = null).

### Lead score is computed, not stored

`scoreLead()` (`apps/api/src/leads/lead-score.ts`) is a pure function, so the score can never be stale and there is no column or backfill. Weights: status New 10 / Contacted 20 / Qualified 30 / Converted 35; priority High 15 / Medium 8 / Low 0; source Referral 10 / Website 6 / Social media 4 / Other 2; +4 per activity in the last 14 days (max +16); an open deal +10, +5 more when open deals total $25,000 or more; -5 per overdue pending task (max -15); -10 with no activity for 30+ days on a lead older than 30 days. Clamped to 0-100 (the best possible lead scores 91); Lost leads are 0 with the single factor "Lead is lost". Hot >= 70, Warm >= 40, else Cold. The list loads the page's signals with relation `_count` and small nested selects in the same query (a constant number of queries, never one per row) and returns only `{ value, band }`; the detail reuses the activities, deals and tasks it already loads and returns the factors. Because it is computed on read, the score is not sortable or filterable server-side. The follow-up filter uses the lead's pending tasks and lives in the shared `buildWhere`, so the CSV export honours it.

### Kanban board reuses the stage endpoint

`GET /deals/board` is read-only (one `groupBy` for counts/values plus one `findMany` per column, sent in parallel). Moving a card calls the existing `PATCH /deals/:id/stage`, so stage history, `closedAt` and the note activity stay in one transaction in one place; the board only updates the UI optimistically and rolls back (with an error message) if the API refuses. Won / Lost columns cover only the last 90 days so the board stays about the current pipeline; their count and value describe exactly that window, and open columns count every open deal even when only 50 cards are shown.

### CSV import: same rules as the forms, all or nothing

Each row is turned into the create DTO (`CreateLeadDto` / `CreateContactDto` / `CreateCompanyDto`) and validated with class-validator, so the import and the forms cannot disagree; errors are reported per spreadsheet row (header = row 1) and column. Headers are case-insensitive, accept the export's headers plus a few aliases, unknown columns only warn, and the export-only columns (Created, Archived, Next follow-up, Contacts) are ignored (rows come in as active records). Values accept labels or enum codes (`Social media` / `SOCIAL_MEDIA`) and the export's leading `'` formula guard is removed. Leads: `Company` links an existing company by name (case-insensitive), otherwise stays free text; `Owner` is an email or name, empty means the importer, only admins can assign others or leave a lead `Unassigned`. Contacts need an existing company; duplicate emails (leads, contacts) or names (companies, also against existing ones) in the file are row errors. Commit re-validates, then writes in one transaction; leads go through the same `createInTx` as `POST /leads`, so Qualified rows get their follow-up task exactly once. The text is sent as JSON, so the three import routes get a 2 MB body limit (everything else keeps Nest's 100 kb); the 1 MB text and 1,000 row limits are enforced with a 400. Money columns are not handled because none of these entities has one. A failed commit returns 400 with the report in a `report` field of the error body.

### CSV export: shared filters, safe cells

Each list service builds its Prisma `where` (ownership scope included) and `orderBy` in one method used by both the list and the export, so a file can never contain rows the list would not show (a rep exports only what they can see). Files are UTF-8 with BOM (Excel), CRLF lines, RFC 4180 quoting, readable labels, ISO dates and money with 2 decimals, capped at 5,000 rows (`X-Export-Truncated: true` when cut). Text cells starting with `=`, `+`, `-`, `@`, tab or CR get a leading `'` (OWASP CSV-injection guidance), because lead names, notes and similar fields are user-entered and would otherwise run as formulas in Excel; numbers are untouched. Side effect: a phone like `+1555...` is exported as `'+1555...`.

### Dashboard metrics

Two kinds of numbers: *range-based* (new leads, won value/count, lost count, win rate, completed tasks use the selected dates) and *snapshots* (lead status counts, open pipeline, pending/overdue tasks describe "now" and ignore the range), because "what is in the pipeline" is only meaningful today while "what did we win" is about a period. "Days" are local days of the effective time zone with `to` inclusive: a range starts at local midnight of `from` and ends at local midnight after `to`, "due today" uses the same day, and CSV exports print dates in that zone. Timestamps are still stored in UTC and the browser still shows them in its own zone; only the question "which day is this" uses the effective zone, so a lead created at 02:30 in Karachi on 5 March is counted on 5 March, not 4 March. The effective zone is `APP_TIMEZONE` when set, otherwise the browser's zone, which the web app sends with every call in an `X-Time-Zone` header (validated; invalid or missing means UTC, e.g. for Swagger or curl). The header is read by a middleware into `AsyncLocalStorage`, so services ask `getAppTimeZone()` without passing the request around. By default it just works for every user; a business that needs everyone's dashboards and exports to agree (monthly targets, commission) sets `APP_TIMEZONE` once, the same trade-off CRMs such as Salesforce make with a company time zone. Date-only values (a deal's expected close date) are plain calendar days and are never shifted. Everything is computed with database aggregates (`count`, `groupBy`, `aggregate`), never by loading rows into Node; archived leads/deals are excluded.

### AI

The API key lives only on the server and the call goes through an `AiProvider` interface (DeepSeek implementation), so it is swappable and mockable in tests. *Data minimisation:* only name, company, status, priority, source, notes, a few recent activity notes, deals and open tasks are sent; **never email or phone**. The prompt tells the model to use only the given facts and to say "unknown" instead of inventing details (anti-hallucination). Email drafts are requested as JSON and validated. Error mapping: no key -> **503**, timeout -> **504**, provider error or unusable output -> **502** (the provider's response body is never echoed). AI output is returned to the UI only: it never writes CRM records and never sends email; the user edits and copies the draft.

### Automation: a small fixed set of rules, not a rule builder

Four built-in rules (first contact, Qualified follow-up, Proposal follow-up, Won kick-off) are code, because each needs its own logic (and the rules differ in what they react to) and a generic builder would be a lot of surface to get right and test. What an admin can change is stored: `AutomationRule` has one row per rule key with `enabled` and `dueInDays` (a `CHECK` keeps it between 1 and 30). Names and descriptions live in code. The migration inserts the four rows (all on), so a fresh deploy needs no seeding; a missing row counts as "enabled, default days". Every rule runs inside the transaction of the change that triggers it (lead create/update, deal create/stage change), so the change, the task and the notification are saved together or not at all. Idempotency comes from the database: `AutomationRun` has `UNIQUE (rule, entityId)` and the service inserts with `INSERT ... ON CONFLICT DO NOTHING` (`createMany({ skipDuplicates: true })`). One affected row means "I own this event, create the task"; zero rows means "already handled". It is once per lead or deal: moving a lead away from Qualified and back creates no second task. A plain `INSERT` would also be unique-safe, but on conflict Postgres **aborts the whole transaction**, which would roll back the user's change; `ON CONFLICT DO NOTHING` avoids that, and concurrent requests cannot both win. A **disabled rule returns before touching `AutomationRun`**, so it leaves no trace and is not "used up": enabling it later fires on the next new event, and it never back-fills events that happened while it was off (stated on the page). **Winning a deal converting its lead is not a rule.** It is part of the deal stage logic (`convertLeadOnWin` in `deals.service.ts`), because "won deal means converted lead" should hold even when an admin turns the kick-off rule off; the rule is only the task. It runs in the deal's transaction on every transition into Won (stage change or created Won), writes `Converted` directly (so converting can never fire the lead rules), skips an archived or already Converted lead, and is not undone when the deal moves back out of Won.

### Lead status history, not just an activity note

`LeadStatusHistory` mirrors `DealStageHistory`: a row on creation (`fromStatus` null) and on every real status change, in the same transaction as the change, including the Won -> Converted conversion (changed by the person who won the deal). The lead detail returns it as `statusHistory` and the Activity tab shows it as quiet rows between the notes. It is deliberately a separate table, not `Activity`: the lead score counts activities as engagement and a status change is not engagement. Existing leads get no back-filled rows.

### Automatic tasks follow the lead

An admin creating an unassigned lead gets the First contact task (someone has to own it). When the lead is later assigned, its pending `AUTOMATION` tasks move to the new owner in the same transaction; manual tasks are never touched and nothing moves when a lead is unassigned. The lead form says so while Owner is Unassigned.

### Search covers what people type

Lead search matches name, email, phone, the typed company name and the linked company's name; contacts match first, last and full name (each word of the term must match the first or last name, in any order), email, phone and company name; companies match name, website and industry. It lives in the shared `buildWhere` of each service, so ownership scoping and the CSV export follow automatically. It uses `ILIKE '%term%'`, which no btree index serves; at this app's scale that is a sequential scan of a small table. Past tens of thousands of rows the next step would be `pg_trgm` GIN indexes.

### Record pickers search the server

The deal, task, contact and lead forms use `SearchSelect`, an ARIA combobox that queries the list endpoint (`search`, 20 rows, 200 ms debounce) instead of loading the first 100 records, so a rep with 500 leads can still pick the 300th. Reps only get what the list endpoints already allow them to see.

### Role changes

An admin can edit a user's role in the Users page. An admin cannot change their own role (400) and the last active admin cannot be demoted (409), so the system always has an admin. A role change takes effect on the user's next request (the user is reloaded every time) and does not touch their leads, deals or tasks: a demoted admin keeps whatever they own, and a promoted rep keeps their own records.

### Performance

Prisma's `relationJoins` preview loads relations in one JOINed query instead of one query per relation; list endpoints run the page query and the count concurrently with `Promise.all` (not in a transaction); detail endpoints do a single lookup that doubles as the ownership check. Measured with 250 ms simulated database latency, a heavy page went from 4.8 s to 1.0 s.

### Validation and errors

A global `ValidationPipe` with `whitelist` and `forbidNonWhitelisted` rejects unknown fields (no mass-assignment) and transforms types; route ids are validated with `ParseUUIDPipe`. One exception filter produces the same body for every error, maps Prisma errors (`P2025` -> 404, `P2002` -> 409, `P2003` -> 400), and turns unknown errors into a generic 500 with **no stack trace** in the response.

### Notifications

`NotificationsService` writes each notification with the caller's transaction client, in the same transaction as the change that causes it, so a rolled-back change leaves nothing behind and the automation notifies only when its idempotency row was actually inserted (one per run). Links are nullable FKs (`leadId`/`dealId`/`taskId`) with cascade, so they keep referential integrity; records are archived, never deleted, so links do not dangle. A lead notification fires when the owner changes (not on every edit). Polling instead of websockets keeps the API stateless. There is no retention policy: read notifications stay forever (a cleanup job for old read rows would be the next step).

### Trend charts

Buckets are computed in PostgreSQL (`date_trunc` on the timestamps converted from UTC to the effective zone with `AT TIME ZONE`, two parameterised `$queryRaw` queries for the whole range), then merged into a zero-filled list so every bucket exists. Edge buckets are clipped to the selected range, and ranges needing more than 400 buckets are rejected. No chart library: two small SVG components keep the bundle small and match the UI.

### Money

Deal values are `Decimal(12,2)` in PostgreSQL (no floating-point rounding errors) with a `CHECK (value >= 0)`; the API converts them to numbers for JSON.
