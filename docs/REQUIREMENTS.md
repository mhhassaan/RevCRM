# RevCRM requirements checklist

Maps every requirement of the project brief to where it is implemented. Legend: ✅ done, ⚠️ done with a note, ➖ optional and not done. Paths are relative to the repository root; `api` = `apps/api/src`, `web` = `apps/web`.

## 1. Users & access

| Requirement | Status | Where |
|---|---|---|
| Login with email + password | ✅ | `POST /api/auth/login` (`api/auth/`), page `web/app/login/page.tsx` |
| Two roles: admin and sales rep | ✅ | `Role` enum in `schema.prisma`; `@Roles()` + `RolesGuard` (`api/common/`) |
| Admin manages users (create, edit name and role, activate/deactivate) | ✅ | `api/users/`, page `web/app/(app)/users/page.tsx` (Edit dialog); an admin cannot change their own role and the last active admin cannot be demoted; changing a role does not move the user's records; e2e `auth-users.e2e-spec.ts` |
| Deactivated users cannot log in / use the API | ✅ | user reloaded per request in `api/auth/jwt.strategy.ts`; tests "rejects an existing token after the user is deactivated" |
| Reps see only their own leads/deals/tasks | ✅ | `ownerScope()` in `api/common/utils/ownership.ts`, used by the services; e2e 404 tests |
| Admin sees everything and can assign owners | ✅ | `api/common/utils/assignment.ts`; leads/deals/tasks services |
| Passwords hashed | ✅ | bcryptjs in `api/users/users.service.ts` / `auth.service.ts` |
| Password reset (admin) and change (own); old sessions end | ✅ | `PATCH /users/:id/password`, `POST /auth/change-password`, `User.passwordChangedAt` against the token `iat` (`api/auth/token-validity.ts`); e2e `passwords.e2e-spec.ts` |
| Inactive users get no new work | ✅ | `resolveAssignedUser` and the automation fallbacks; e2e `ownership-rules.e2e-spec.ts` |

## 2. Leads

| Requirement | Status | Where |
|---|---|---|
| Create / edit / view leads with name, email, phone, company, source, status, priority, notes | ✅ | `api/leads/`, `web/app/(app)/leads/`, `web/components/crm/LeadForm.tsx` |
| Statuses New, Contacted, Qualified, Converted, Lost | ✅ | `LeadStatus` enum |
| Assign owner | ✅ | `ownerId` (admin only for others), `LeadForm` |
| Search (name, email, phone, company name typed or linked), filter (status, source, priority, owner), sort, pagination on the server | ✅ | `api/leads/dto/list-leads.dto.ts`, `leads.service.ts` `buildWhere` (shared with the CSV export); e2e `crm-records.e2e-spec.ts` |
| Status history of a lead | ✅ | `LeadStatusHistory` (create, every status change, Won conversion), `statusHistory` on `GET /leads/:id`, rows in the lead Activity tab; e2e `lead-status-history.e2e-spec.ts` |
| Archive / restore (soft delete) | ✅ | `POST /leads/:id/archive`, `/restore`, `archivedAt`; an archived lead is read-only, archiving it archives its open deals with the same timestamp and restore brings them back; e2e `archived-records.e2e-spec.ts` |
| Reassigning a lead moves its open deals and their automatic tasks | ✅ | `leads.service.ts`; e2e `ownership-rules.e2e-spec.ts` |
| Lead detail with related deals, tasks, activities | ✅ | `GET /leads/:id`, `web/app/(app)/leads/[id]/page.tsx` |

## 3. Contacts & companies

| Requirement | Status | Where |
|---|---|---|
| CRUD for contacts and companies | ✅ | `api/contacts/`, `api/companies/`, pages under `web/app/(app)/` |
| Contact belongs to a company; leads/deals link to companies and contacts | ✅ | FKs in `schema.prisma`; forms `ContactForm`, `LeadForm`, `DealFormModal` |
| Search and pagination | ✅ | contacts: first/last/full name, email, phone, company name; companies: name, website, industry (`list-contacts.dto.ts`, `list-companies.dto.ts`, shared `buildWhere`) |
| Record pickers are not limited to the first 100 rows | ✅ | `web/components/ui/SearchSelect.tsx` (async search combobox) in the deal, task, contact and lead forms |
| Detail pages show related records | ✅ | `GET /companies/:id`, `GET /contacts/:id` (reps see only their own leads/deals) |
| Archived companies and contacts | ✅ | stay editable and restorable, but cannot be linked to new records (re-sending an existing link is allowed); `api/common/utils/links.ts` |
| Edit rule | ⚠️ | Shared directory: everyone reads, rep edits only what they created, admin edits all (`assertCanModify`). Interpretation of the brief, documented in the README. |

## 4. Deals

| Requirement | Status | Where |
|---|---|---|
| Deal with title, value, expected close date, linked to a lead (and company/contact) | ✅ | `api/deals/`, `DealFormModal` |
| Pipeline stages New opportunity -> In discussion -> Proposal -> Negotiation -> Won / Lost | ✅ | `DealStage` enum, `deal-stage.rules.ts`, `web/components/crm/StageControl.tsx` |
| Stage history | ✅ | `DealStageHistory`, written in the same transaction (`deals.service.ts` `changeStage`), shown on the deal page |
| Concurrent stage changes | ✅ | the deal row is locked in the transaction (`FOR UPDATE`); same-stage move is a 200 no-op; archived deals are read-only; e2e `deal-stage-lock.e2e-spec.ts` |
| Closed date handling | ✅ | `closedAt` set on Won/Lost, cleared on reopen (`deal-stage.rules.spec.ts`) |
| Winning a deal converts its lead | ✅ | core rule in `deals.service.ts` (`convertLeadOnWin`), same transaction, independent of the automation rules; skipped for archived or already Converted leads; moving the deal back does not un-convert the lead; e2e `automation-rules.e2e-spec.ts` |
| Money stored precisely, non-negative | ✅ | `Decimal(12,2)`, DB `CHECK (value >= 0)` |
| List with search, stage/owner filters, sort, pagination | ✅ | `list-deals.dto.ts`, `web/app/(app)/deals/page.tsx` |

## 5. Tasks & activities

| Requirement | Status | Where |
|---|---|---|
| Follow-up tasks with due dates linked to lead/contact/deal | ✅ | `api/tasks/`, DB CHECK `task_has_parent` |
| Upcoming and overdue views | ✅ | `view=upcoming|overdue|open|all` in `list-tasks.dto.ts`; tabs in `web/app/(app)/tasks/page.tsx` |
| Complete / reopen tasks | ✅ | `PATCH /tasks/:id` sets/clears `completedAt` |
| Assign tasks (admin to anyone, rep to self) | ✅ | `tasks.service.ts` |
| Notes / calls / emails / meetings on leads and deals | ✅ | `api/activities/`, `web/components/crm/ActivityFeed.tsx` |

## 6. Dashboard

| Requirement | Status | Where |
|---|---|---|
| Key metrics: leads by status, new leads, pipeline, won value, win rate, tasks | ✅ | `api/dashboard/dashboard.service.ts`, `web/app/(app)/dashboard/page.tsx` |
| Recent activity feed (extra) | ✅ | `GET /activities/recent` (scoped like its lead/deal, archived hidden); e2e in `deals-tasks-activities.e2e-spec.ts` |
| Date range filter | ✅ | `from`/`to` query, `date-range.ts` (local days of `APP_TIMEZONE`, else the browser's zone, inclusive end); presets in UI |
| Role-based scope (admin all, rep own) | ✅ | `ownerId` forced for reps; per-rep table for admin |
| Computed in the database | ✅ | `count` / `groupBy` / `aggregate`; e2e `dashboard.e2e-spec.ts` checks exact numbers |

## 7. AI lead summary

| Requirement | Status | Where |
|---|---|---|
| Summary of a lead with suggested next steps | ✅ | `POST /api/ai/leads/:id/summary` (`api/ai/ai.service.ts`), UI `web/components/crm/AiAssistantCard.tsx` |
| Real LLM through a backend provider | ✅ | DeepSeek via `api/ai/deepseek.provider.ts` behind `AiProvider` |
| Key kept on the server | ✅ | `DEEPSEEK_API_KEY` read only in the API |

## 8. AI email draft

| Requirement | Status | Where |
|---|---|---|
| Draft a sales email (subject + body) for a lead | ✅ | `POST /api/ai/leads/:id/email-draft`, `EmailDraftDto` (purpose, tone, instructions) |
| User can edit and copy; nothing sent automatically | ✅ | editable fields and "Copy to clipboard" in `AiAssistantCard`; no email sending code exists |
| Optional save | ✅ | "Save as activity" stores the draft as an activity note (user action) |

## 9. AI safety

| Requirement | Status | Where |
|---|---|---|
| Minimal data sent, no email/phone | ✅ | `api/ai/lead-context.ts`; tests `lead-context.spec.ts` and e2e "does not send the lead email or phone" |
| Anti-hallucination instructions | ✅ | prompts in `ai.service.ts` ("use only the given facts", "unknown") |
| Output validated | ✅ | `ai.parsing.ts` (invalid -> 502) |
| Timeouts and failures handled | ✅ | `AI_TIMEOUT_MS` -> 504; provider error -> 502; no key -> 503; tests with mocked provider |
| AI never modifies CRM data | ✅ | e2e "AI calls do not modify any CRM record" |
| Ownership checked before AI call | ✅ | e2e "a rep cannot use AI on another rep's lead (404)" |
| Automated tests use a mock, not the real API | ✅ | `AI_PROVIDER` override in `test/ai-automation.e2e-spec.ts`; `deepseek.provider.spec.ts` mocks `fetch` |

## 10. Automation

| Requirement | Status | Where |
|---|---|---|
| One automation: lead Qualified -> follow-up task | ✅ | `api/automation/automation.service.ts`, called from `leads.service.ts` |
| Same transaction as the status change | ✅ | `$transaction` in `leads.service.ts` create/update (and `deals.service.ts` for the deal rules) |
| Idempotent (no duplicates, also under concurrency) | ✅ | `AutomationRun` UNIQUE (rule, entityId) + `createMany({ skipDuplicates })`; unit + e2e tests incl. two concurrent PATCHes |
| Visible in UI | ✅ | task with source AUTOMATION and "Automation" badge (`web/app/(app)/tasks/page.tsx`, `TasksCard`) |
| Semantics documented | ✅ | once per lead (README "Design decisions", `docs/PLAN.md`) |
| Beyond the brief: four rules, admin can switch them off and set due days | ✅ | see "Optional improvements"; page `/automations` (admin) |

## 11. Technical expectations

| Requirement | Status | Where |
|---|---|---|
| REST API with layering (controller -> service -> data) | ✅ | one module per resource; no Prisma calls in controllers |
| Input validation | ✅ | class-validator DTOs, global `ValidationPipe` (whitelist, forbidNonWhitelisted) in `api/setup.ts`; strict dates (`@IsCrmDate`, `YYYY-MM-DD` or full ISO, 1900-2100) and `NoNulPipe` (NUL characters are a 400); linked records must agree (`api/common/utils/links.ts`); e2e `input-validation.e2e-spec.ts` |
| Consistent error responses | ✅ | `common/filters/all-exceptions.filter.ts` |
| Server-side filtering, sorting, pagination | ✅ | `common/dto/pagination.dto.ts` + whitelisted `sortBy` per resource |
| Transactions for multi-step writes | ✅ | deal create/stage change, lead create/update + automation (`$transaction`) |
| Environment variables, `.env.example` | ✅ | `apps/api/.env.example`, `.env.test.example`, `apps/web/.env.example` |
| Migrations and seed | ✅ | `apps/api/prisma/migrations/`, `prisma/seed.ts`; `npm run db:deploy`, `db:seed` |
| Frontend: login, lists, forms, detail pages, loading/error/empty states | ✅ | `web/app/`, `web/components/ui/` (`EmptyState`, `Skeleton`, `Alert`, toasts); list + detail layouts (`web/app/(app)/*/layout.tsx`), command palette `web/components/CommandPalette.tsx` |
| Swagger/OpenAPI | ✅ | `/api/docs`, `docs/openapi.json` |

## 12. Database

| Requirement | Status | Where |
|---|---|---|
| Primary keys, foreign keys, constraints | ✅ | `schema.prisma`; UUID PKs; FKs `ON DELETE RESTRICT`; cascade only for history and notification rows (`DealStageHistory`, `LeadStatusHistory`, `Notification`), `SET NULL` for optional actor links |
| Timestamps | ✅ | `createdAt`/`updatedAt` on all mutable tables; `archivedAt`, `closedAt`, `completedAt` |
| Invalid relationships prevented | ✅ | FKs, DB CHECKs (`task_has_parent`, `activity_has_parent`, `deal_value_non_negative`), unique constraints, service-level checks (inactive assignee rejected, contact must work at the linked company, a task's deal must belong to its lead) |
| ERD | ✅ | `docs/ERD.md` (Mermaid) and `docs/erd.png` |
| Indexes | ✅ | on filter/sort/FK lookup columns, listed in `docs/ERD.md` |
| Seed data | ✅ | synthetic, `prisma/seed.ts` |

## Security

| Requirement | Status | Where |
|---|---|---|
| Hashed passwords | ✅ | bcrypt cost 10 |
| Secure sessions | ✅ | httpOnly, sameSite=lax cookie; `secure` flag in production; JWT secret from env, and the API refuses to start with the placeholder or a secret shorter than 24 characters (`assertValidJwtSecret`); a password reset or change ends older tokens |
| Authorization on every endpoint | ✅ | global `JwtAuthGuard` + `RolesGuard` (`app.module.ts`); only login/logout are `@Public()` |
| Ownership enforcement / no data leaks | ✅ | services, 404 for foreign records |
| No secrets in repo | ✅ | `.env*` git-ignored; examples contain placeholders only |
| No stack traces or provider errors leaked | ✅ | exception filter; AI provider body not echoed |
| Mass-assignment protection | ✅ | `forbidNonWhitelisted` |
| Security headers (helmet) | ✅ | `helmet()` in `api/setup.ts`; web headers in `web/next.config.ts` (no CSP on Next, see README "Security"); e2e "sends helmet headers" |
| Rate limiting | ✅ | `@nestjs/throttler` global guard in `api/app.module.ts`, limits in `api/common/throttle.config.ts` (120/min general, login 5/min, AI 10/min, env-configurable); e2e `security.e2e-spec.ts` |

## Testing

| Requirement | Status | Where |
|---|---|---|
| Unit tests | ✅ | `npm test`: 25 suites, 333 tests (`api/**/*.spec.ts`) |
| Integration / e2e tests against a real DB | ✅ | `npm run test:e2e`: 20 suites, 339 tests (`apps/api/test/`) |
| Auth, validation, ownership, business rules covered | ✅ | see README "Testing" |
| AI tested with a mock provider, including failures | ✅ | timeout, provider error, invalid output, no PII |
| Automation idempotency tested (incl. concurrency) | ✅ | `ai-automation.e2e-spec.ts`, `automation-rules.e2e-spec.ts`, `automation.service.spec.ts` |
| Safe test DB | ✅ | `crm_test` guard in `test/global-setup.ts` |
| Instructions to run tests | ✅ | README "Testing" |
| Frontend automated tests | ✅ | `npm run test:browser`: 13 Playwright tests plus setup in 7 specs (`apps/web/e2e/`: `auth`, `lead-to-won`, `search-select`, `ownership`, `ai-summary`, `passwords`, `format-money`) on the `crm_browser` database with a fake AI server; the rest of the UI is checked manually (demo script), type-checked, linted and built |

## Submission

| Requirement | Status | Where |
|---|---|---|
| Repository with meaningful commits, clear structure | ✅ | conventional-style commits on per-phase branches merged by PR; structure in README |
| README: prerequisites, env vars, DB setup/migrations/seed, run commands | ✅ | `README.md` |
| `.env.example` with names only | ✅ | placeholders, short comments |
| Database design: migrations, seed, ERD | ✅ | `apps/api/prisma/`, `docs/ERD.md` |
| API documentation | ✅ | Swagger at `/api/docs`, `docs/openapi.json` |
| Tests and how to run | ✅ | README |
| Demo covering login, leads/contacts, deals, follow-up, dashboard, AI, automation | ✅ (script) | `docs/DEMO.md`. The recording itself is for the author to make. |
| Understand and explain the code | ✅ | README "Design decisions" and the talking points in `docs/DEMO.md` |

## Optional improvements

| Item | Status |
|---|---|
| Kanban board for deals | ✅ `GET /deals/board`, `DealsBoard.tsx` (drag & drop, keyboard, "Move to" menu); e2e `kanban-export.e2e-spec.ts` |
| CSV export | ✅ `/leads|deals|tasks|contacts|companies/export`, shared filter builders, formula-injection protection |
| In-app notifications | ✅ `NotificationsService` (written in the causing transaction), `/notifications` endpoints, `NotificationBell.tsx`; e2e `notifications.e2e-spec.ts`; no retention policy |
| CSV import | ✅ `POST /leads|contacts|companies/import` (`{ csv, dryRun }`), `api/src/common/utils/csv-parse.ts` + `csv-import.ts`, row-level report, all-or-nothing commit; web `components/crm/ImportCsvButton.tsx` |
| Lead scoring | ✅ computed on read, explained by factors (`lead-score.ts`, unit + `lead-score.e2e-spec.ts`); plus computed next follow-up and a follow-up filter |
| More automation rules | ✅ four built-in rules (first contact, Qualified follow-up, Proposal follow-up, Won kick-off task), admin on/off and due days (`AutomationRule`, `GET/PATCH /automation/rules`, `web/app/(app)/automations/page.tsx`); unit `automation.service.spec.ts`, e2e `automation-rules.e2e-spec.ts`; open automatic tasks follow a lead to its new owner (`lead-task-reassignment.e2e-spec.ts`) |
| Sales trend charts | ✅ `GET /dashboard/trends` (`api/dashboard/trends.ts`), `web/components/charts/BarChart.tsx`; unit `trends.spec.ts`, e2e `dashboard.e2e-spec.ts` |
