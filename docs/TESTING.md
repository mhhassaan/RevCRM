# Testing

How RevCRM is tested: what each suite covers, how to run it and how the test databases are protected.

```bash
npm test              # unit tests: 25 suites, 333 tests, no database needed
npm run test:e2e      # end-to-end tests: 20 suites, 339 tests, need PostgreSQL (crm_test)
npm run test:browser  # Playwright browser tests: 7 spec files, 13 tests plus setup, need PostgreSQL (crm_browser)
```

## Safety guard

The e2e global setup resets the database named in `apps/api/.env.test` (`prisma migrate reset`). It refuses to run unless that `DATABASE_URL` contains `crm_test`, so it can never wipe your dev database. Test workers also load `.env.test` instead of `.env`.

## Unit tests

Services with a mocked Prisma, and pure functions.

- Auth (`auth.service.spec.ts`): password check, inactive users rejected, token contents, tokens stamped with a whole-second `iat` (also right after a very recent password change), `changePassword` (wrong current password is a 400, same password refused, saves hash and `passwordChangedAt`, returns a fresh token).
- Users: password hashing, duplicate email (409), an admin cannot deactivate themselves, cannot change their own role, the last active admin cannot be demoted; `resetPassword` hashes, records the change time and returns no hash (400 for your own account, 404 for an unknown user).
- Leads / tasks services: ownership scoping (404 for others' records), assignment rules (reps cannot assign to others, inactive/unknown users rejected), `completedAt` handling, overdue flag; reassigning a lead moves its open deals and their automatic tasks (not Won, Lost or archived ones), and nothing moves when the owner is unchanged or the lead is unassigned.
- Deal stage rules: allowed transitions, `closedAt` set / cleared.
- Dashboard: date-range resolution in the effective time zone (APP_TIMEZONE, else the browser's `X-Time-Zone`, else UTC), inclusive `to`, validation. Time zone helper (UTC, Asia/Karachi, Asia/Kolkata, Pacific/Kiritimati, America/New_York across both DST changes) and trend buckets as local days.
- AI: prompt context building (fields included, newest activities, truncation, "unknown" for missing data, **never email/phone**), response parsing/validation, DeepSeek provider with mocked `fetch` (missing key -> 503, timeout -> 504, non-2xx and garbage -> 502).
- CSV util (RFC 4180 quoting, injection prefix, BOM/CRLF, row cap), the CSV parser and import normalisation (headers, aliases, enums, formula guard, row limits) and the pure board assembly.
- Automation: transition detection for all four rules (only into Qualified / Proposal / Won), assignee choice, due days, a disabled rule writes no run row, duplicate event creates nothing, the Won kick-off rule only creates its task (lead conversion lives in the deal logic); the rule definitions and defaults; a deal task goes to the acting user when the deal owner is inactive.
- Dates (`crm-date.spec.ts`): `parseCrmDate` accepts plain days and ISO date-times with a zone and rejects week dates, ordinal dates, impossible days (30 February), years outside 1900-2100, time zone offsets out of range and non-strings; `dateOnly` refuses a date-time; `@IsCrmDate` messages.
- NUL characters (`no-nul.pipe.spec.ts`): clean values pass unchanged, NUL in body, query and path values is a 400, custom decorators are not checked, and the deep check stops at a sane depth.
- JWT secret (`jwt-secret.spec.ts`): a good secret passes; the placeholder, a short or an empty value are refused, and every message says how to generate one.
- Token validity (`token-validity.spec.ts`): tokens are valid when the password never changed; a token from before the change or the same second is not; a later one is; a token without `iat` is not once the password changed; tokens from `issuedAtFor` are always valid.
- Linked records (`links.spec.ts`): unknown company or contact (400), archived ones (400 unless the record already had it), a contact must work at the company (using what the record already has for the field not sent), no check when no link is touched, clearing a link is fine.
- Assignment (`assignment.spec.ts`): reps get themselves or a 403, admins can pick an active user only, re-sending the current inactive owner is not a change, a new deal falls back to the lead owner or an active admin.
- Notifications: also `movedWorkText` (the "Includes 2 open deals and 1 open task." wording) and the existing notification rules.

## End-to-end tests

The full Nest app with Supertest against a real PostgreSQL database.

- Auth & users: login/logout/me, cookie and Bearer auth, wrong password, deactivated user locked out on the next request, admin-only routes (403), validation errors.
- Ownership: a rep gets **404** for another rep's leads/deals/tasks/AI calls; companies/contacts edit rule (403 for non-creators); admin sees everything.
- Validation: unknown fields rejected, bad UUIDs, bad enums, negative deal value, invalid pagination -> consistent 400 body.
- Leads, companies, contacts: CRUD, search (each searched field finds the record; a rep only finds their own leads; the CSV export honours the search), filters, sorting, pagination metadata, archive/restore.
- Deals / tasks / activities: stage changes with history and `closedAt`, reopen, same-stage move is a 200 no-op, task upcoming/overdue/all views, completing sets `completedAt`, a task must link a lead, deal or contact.
- Dashboard: exact numbers for admin and rep, date range moving won value, inclusive end date, owner filter, foreign `ownerId` ignored.
- AI (provider mocked): shapes of summary/draft, options reach the prompt, 404 on foreign lead, 504 timeout, 502 provider error / invalid output, no email/phone in the prompt, no CRM record changed.
- Automation (`ai-automation.e2e-spec.ts`): one AUTOMATION task when a lead is qualified, once per lead even after Qualified -> Contacted -> Qualified, event replay creates nothing, **two concurrent requests create exactly one task and one run row**, created-as-Qualified, unowned lead.
- Lead status history (`lead-status-history.e2e-spec.ts`): a row on create and on every real status change (not on a same-status PATCH), the Won conversion, CSV import, newest first with the author's name on the lead detail, 404 for another rep, no effect on the lead score or the activity list.
- Task reassignment (`lead-task-reassignment.e2e-spec.ts`): assigning an unassigned lead moves its pending automatic tasks to the new owner (manual, completed and unassigned-again cases stay), the notification body mentions the count.
- Automation rules (`automation-rules.e2e-spec.ts`): every rule fires once (repeat transitions and replays create nothing), due date follows `dueInDays`, a **disabled rule creates nothing and leaves no run row** so re-enabling fires on the next new event (no back-fill), **Won converts the lead and writes the note in the deal's transaction even when the kick-off rule is off**, and the whole thing rolls back if anything after it fails, owner/actor assignment and notifications, `GET`/`PATCH /api/automation/rules` shape, run counts, validation, 401/403/404. The rule settings table is configuration: specs never wipe it and restore the defaults afterwards.
- Board and export (`kanban-export.e2e-spec.ts`): 6 columns in pipeline order, counts/totals, rep scope, Won/Lost only last 90 days, archived excluded, card caps, a PATCH stage move shows on the board; CSV content type, filename, BOM, header row, row count equals the filtered list, rep export excludes others' leads, filters, formula-injection prefix, overdue tasks view, 401.
- Time zone (`timezone.e2e-spec.ts`, mostly with `APP_TIMEZONE=Asia/Karachi`): without APP_TIMEZONE the `X-Time-Zone` header decides the days (and an invalid header falls back to UTC), APP_TIMEZONE overrides the header, `/auth/me` exposes the zone and its source, a lead created at 21:30Z counts on the next local day, local midnight edges for leads and won/lost deals, "due today" boundaries, trend sums equal the summary for day/week/month buckets, CSV dates use the local day while the date-only expected close does not shift.
- Archived records (`archived-records.e2e-spec.ts`): archived leads and deals are read-only (update, stage change, new task, note or deal are 400) but readable and editable again after restore; archived companies and contacts cannot be linked to new records, an already-linked one can be re-sent, and they stay editable; archiving a lead archives its open deals with the same timestamp, leaves Won and Lost alone, and restore brings back exactly those; a deal cannot be restored while its lead is archived; tasks on archived records leave the upcoming, overdue and open views, the dashboard and the CSV export, while Won revenue stays.
- Deal stage lock (`deal-stage-lock.e2e-spec.ts`): five identical concurrent moves write one history row and one notification, concurrent moves to different stages keep the chain unbroken, a same-stage move writes nothing and keeps `closedAt`, a same-stage move with a note only saves the note, a normal move with a note keeps "Stage changed", another rep still gets 404.
- Input validation (`input-validation.e2e-spec.ts`): bad task due dates, deal close dates and dashboard `from` / `to` are 400 (and the lists still work; null clears a close date), NUL characters in a PATCH, a create or a CSV import body are 400 with nothing saved, unicode text still works, names and titles are trimmed and cannot be blank.
- Ownership rules (`ownership-rules.e2e-spec.ts`): reassigning a lead moves its open deals and their automatic tasks (Won, Lost, archived and manual work stay) and the notification counts them, lead and deal detail flag what the viewer can open or update (`canOpen`, `canUpdate`), inactive owners get no new work (tasks go to the admin or the actor, explicit inactive owner is 400) while re-saving existing records still works, and linked records must agree (contact from another company, task deal from another lead).
- Passwords (`passwords.e2e-spec.ts`): admin reset (`PATCH /users/:id/password`) sets the password, ends the old sessions and leaves other users and the admin alone, follows the 8 to 72 character rule, is admin-only, 400 for your own account, 404/400/401 cases, works for an inactive user; self change (`POST /auth/change-password`) keeps this session with a fresh cookie and ends the others, rejects a wrong current or identical password, needs a session; an older Bearer token is rejected too.
- Startup checks (`startup-checks.e2e-spec.ts`): the app refuses to boot with the placeholder, a short or an empty `JWT_SECRET` (and the error says how to generate one) and starts with a good one.
- Security (`security.e2e-spec.ts`): helmet headers present and `X-Powered-By` absent, Swagger UI still served; login blocked after 5 attempts with the standard 429 body and `Retry-After` (even the correct password is refused while blocked), clients counted separately by IP, AI endpoints blocked after their limit without calling the provider, general limit on other routes, and `POST /api/auth/change-password` has its own login-style limit (a wrong current password is a 400 until blocked). This suite lowers the limits for its own app and restores them afterwards.

## Browser tests

Playwright 1.63, in `apps/web/e2e/`. A small suite for the main journey, driving a real Chromium through the built web app, the built API and a fake OpenAI-compatible AI server (port 4555), so the whole path browser -> API -> database -> provider is exercised.

- `auth.spec.ts`: logged-out visit to `/dashboard` redirects to `/login`, a wrong password shows "Invalid email or password", login lands on the dashboard, logout returns to `/login` and the session is gone.
- `lead-to-won.spec.ts` (serial, as the rep Sara): create a lead (listed, score card, First contact task), set Qualified (follow-up task) and log a call, create a deal, move it to Proposal (follow-up task) and Won through the stage menu with the confirmation dialog (kick-off task), the lead is now Converted and its Activity tab shows the status changes.
- `search-select.spec.ts` (serial, as Sara): the record pickers (search as you type, arrow keys, Enter, Escape closes the list before the dialog): create a deal choosing the lead through the combobox, create a task choosing a lead.
- `ownership.spec.ts`: Sara opening Omar's lead by URL gets "This lead does not exist or you do not have access to it", has no Users or Automations in the sidebar, and `/users` shows the admin-only message.
- `ai-summary.spec.ts`: Generate summary shows the fake provider's text and follow-ups.
- `passwords.spec.ts`: a user changes their own password from the account menu (a wrong current password is shown, a right one keeps the session), the old password stops working, and an admin resetting that user's password ends their open session.
- `format-money.spec.ts`: money shows cents only when the amount has them, and float noise does not invent cents.
- `auth.setup.ts` logs in once through the form and stores the session for the rep journeys.

### Running the browser tests

`npm run test:browser` **rebuilds** the API and the web app first (`scripts/test-browser.mjs`), because the Next rewrite of `/api/*` is baked in at build time and the web app must be built with `API_URL=http://localhost:4100`. That overwrites `apps/web/.next`, so run `npm run build` again before a normal `npm run start`. Playwright then starts the fake AI server (4555), the API (4100) and the web app (3100), resets and seeds the database and runs the tests. Needs PostgreSQL and a Chromium (`npx playwright install chromium`, or set `PW_CHROMIUM_PATH` to an existing binary).

The suite uses its own database, **`crm_browser`** (`createdb -U postgres crm_browser`). The default URL is `postgresql://postgres:postgres@localhost:5432/crm_browser?schema=public`; set `BROWSER_DATABASE_URL` to use another one. `apps/web/e2e/support/start-api.mjs` refuses to run unless the URL contains `crm_browser`, then runs `prisma migrate reset --force` (which seeds), so every run starts from the known seed data and never touches `crm` or `crm_test`. Records the tests create have a timestamp in their names. Failures keep a trace and a screenshot in `apps/web/test-results/`.

## What is not automated

No test calls the real DeepSeek API. The rest of the web UI is verified manually (see [docs/DEMO.md](docs/DEMO.md)) and by type-check, lint and production build.
