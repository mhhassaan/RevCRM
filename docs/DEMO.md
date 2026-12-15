# RevCRM demo script (about 10 minutes)

Goal: show login, lead and contact management, deal progression, follow-up tasks, the dashboard, the AI output and the automation, and be able to explain why each part works the way it does.

**Before you start**

```bash
npm run db:seed        # fresh demo data (wipes the dev database!)
npm run dev:api        # terminal 1  -> http://localhost:4000
npm run dev:web        # terminal 2  -> http://localhost:3000
```

Have two browser profiles (or one normal + one private window): one for **admin**, one for **Sara**. Accounts: `admin@crm.local` / `Admin123!`, `sara@crm.local` and `omar@crm.local` / `Sales123!`. Add `DEEPSEEK_API_KEY` to `apps/api/.env` before the AI step.

---

## 1. Login and dashboard as admin (1.5 min)

1. Open http://localhost:3000. You are redirected to `/login`. Sign in as **admin@crm.local**.
2. Land on **Dashboard**. Point at the KPI cards (new leads, won value, win rate, completed tasks), the lead-status bars, the pipeline-by-stage bars and the per-rep table. Switch the date preset (7 / 30 / 90 days, custom).
   - *Talking point:* "Won value, new leads and win rate depend on the date range; lead status counts, open pipeline and pending/overdue tasks are snapshots of right now. All of it is computed with database aggregates, not in the browser."
3. Note the "Admin: overall" view; filter by a single rep.

## 2. Users page (1 min)

1. Open **Users**. Click **New user**, create `demo.rep@crm.local` with a password, role Sales rep.
2. Click **Deactivate** on that user. Try to deactivate yourself (the API refuses).
   - *Talking point:* "The API reloads the user from the database on every request, so deactivating someone locks them out immediately, not when their token expires. Passwords are stored as bcrypt hashes."

## 3. Leads, companies and contacts (2 min)

1. Open **Leads**. Type in the search box (debounced), filter by status and source, sort a column, go to page 2. Show that the URL keeps the filters.
   - *Talking point:* "Search, filter, sort and pagination all run on the server with whitelisted sort fields; the response has `data` and `meta`."
2. **New lead**: name, email, company, source, priority, **Owner = Sara**. Save.
3. Open **Companies** and **Contacts**: shared directory, search, open a company to see its contacts, leads and deals. Open the lead you just created and show it can link a company/contact.
   - *Talking point:* "Companies and contacts are shared by everyone, but a rep can edit only what they created; admin can edit all."

## 4. Sign in as Sara: personal scope (1 min)

1. In the other window sign in as **sara@crm.local**.
2. Show that her Leads list, Deals, Tasks and Dashboard contain only her own records, and the new lead is there.
3. Copy the URL of one of **Omar's** leads (get it from the admin window) and open it as Sara: **"not found"**.
   - *Talking point:* "Ownership is enforced in the services, not the UI. Someone else's record returns 404 instead of 403 so the API does not even reveal that it exists. The e2e tests check this for leads, deals, tasks and AI calls."

## 5. AI summary and email draft (1.5 min)

1. As Sara open the new lead (add a note first with **Add note** if it is empty: "Asked about pricing, wants a demo next week").
2. In the AI assistant card click **Generate summary**: summary plus suggested follow-ups.
3. Pick purpose/tone, add an instruction, click **Draft email**. Edit the subject/body, click **Copy to clipboard**. Mention the optional "Save as activity".
   - *Talking point:* "The browser calls my API, the API calls DeepSeek, so the key never reaches the browser. Only name, company, status, notes, activity and deals are sent, never email or phone, and the prompt says 'say unknown instead of inventing'. Nothing is sent and no record is changed; the user reviews the draft."
   - *Failure modes:* no key -> 503, timeout -> 504, provider/invalid output -> 502, each with the normal error body.

**If the AI key is missing:** the buttons show "AI assistant is not configured" (503). Say that this is the designed behaviour, show the error mapping in Swagger (`/api/docs`, the `ai` group) and the mocked-provider e2e tests (`npm run test:e2e`), and show a pre-recorded or screenshot output if you have one.

## 6. Automation: Qualified creates a follow-up task (1.5 min)

1. On the lead, change **Status** to **Qualified** and save.
2. Open **Tasks**: a task "Follow up with qualified lead: ..." due in 2 days, assigned to Sara, with the **Automation** badge. (It also appears in the lead's Tasks section.)
3. Change the lead to Contacted, then Qualified again: **no second task**.
   - *Talking point:* "The task is created in the same database transaction as the status change. Duplicates are prevented by the database: a unique (rule, lead) row in `AutomationRun`, inserted with `ON CONFLICT DO NOTHING`. A plain insert would abort the whole Postgres transaction on conflict, rolling back the lead update. The e2e test fires two concurrent requests and gets exactly one task."

## 7. Deal progression (1.5 min)

1. On the lead click **New deal** (title, value, expected close date).
2. On the deal page use the stage stepper: New opportunity -> In discussion -> Proposal -> Negotiation -> **Won**. For Won, write a note (e.g. "Signed 12-month contract") and confirm.
3. Show the **stage history** timeline (every step, who and when), the note in the activity feed, and that `closedAt` is now set. Optionally move it back to Negotiation to show it is cleared.
   - *Talking point:* "Stage, history row, closedAt and note are saved in one transaction, so the history can never disagree with the deal. Value is `Decimal(12,2)` with a CHECK >= 0, so no float rounding errors."
4. Go back to **Dashboard** (as Sara, then admin): the won value and count went up.

## 7b. Optional: Kanban board and CSV export (1.5 min)

1. As Sara open **Deals** and switch to **Board**. Drag a card from *New opportunity* to *In discussion* (it moves at once), then drag one to **Won**: confirm in the dialog (add a note). Open that deal: the stage history has a new entry and `closedAt` is set. Show the keyboard fallback: the **Move to...** select on a card.
   - *Talking point:* "The board does not have its own save path: a drop calls the same `PATCH /deals/:id/stage`, so history, `closedAt` and the transaction rules live in one place. The UI moves the card optimistically and rolls back if the API says no."
2. As admin open **Leads**, filter `Status = Qualified` and click **Export CSV**; open the file in Excel (non-ASCII text is fine thanks to the BOM). The rows match the filtered list.
   - *Talking point:* "Export and list share one filter builder, so ownership and filters cannot drift apart. Cells that start with `=`, `+`, `-` or `@` are prefixed with a quote against CSV injection. Import is not implemented."

## 8. Tasks (0.5 min)

1. **Tasks** -> **Overdue** tab (seed data has overdue tasks, highlighted). Click **Complete** on one; it moves out of Overdue. Show the Upcoming and All tabs and **New task** (linked to a lead/deal/contact).

## 8b. Optional: rate limiting (0.5 min)

1. Sign out and enter a wrong password on the login page six times in a row. The sixth attempt shows **"Too many login attempts, try again in a minute"** (HTTP 429 with a `Retry-After` header). Wait a minute, or restart the API, before logging in again.
   - *Talking point:* "Login allows 5 attempts per minute per IP, the AI endpoints 10 per minute, everything else 120 per minute (`THROTTLE_*` in `.env`). The limiter runs before authentication, so password guessing is counted, and even the right password is refused while blocked. The API also sends helmet security headers; the web app sends nosniff, frame and referrer headers."

## 9. API docs and tests (1 min)

1. Open http://localhost:4000/api/docs. Show tags, the Authorize button (cookie or Bearer), a list endpoint with its documented query params, and the standard error response.
2. In a terminal run `npm test` (116 unit tests) and `npm run test:e2e` (109 e2e tests on the `crm_test` database), or show a recent green run.
   - *Talking point:* "The e2e suite resets a separate test database and refuses to run unless its name contains `crm_test`, so it cannot wipe real data."
3. Optionally show `docs/ERD.md` for the database design (foreign keys, CHECK constraints, indexes).

---

## Quick Q&A cheat sheet

| Question | Answer |
|---|---|
| Why httpOnly cookie, not localStorage? | JavaScript cannot read it, so XSS cannot steal the token; Next rewrites `/api` so it is same-origin. |
| Why 404 for other people's records? | Do not reveal that a record exists. |
| Why soft delete? | Keeps history and relations intact; restorable. |
| Where are business rules? | In services (`apps/api/src/*/*.service.ts`), covered by unit and e2e tests. |
| How is the automation idempotent? | Unique (rule, entityId) + `ON CONFLICT DO NOTHING` in the same transaction. |
| How do you stop brute-force logins? | `@nestjs/throttler`: 5 login attempts per minute per IP, then 429 + `Retry-After`; bcrypt-hashed passwords; generic "Invalid email or password" message. |
| What if DeepSeek is down? | 502/503/504 with a clear message; the rest of the app is unaffected. |
