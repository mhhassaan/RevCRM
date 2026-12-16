# RevCRM demo script (5 to 8 minutes)

Goal: a tight walkthrough for a screen recording. Every step matches the current UI. Speak the *talking points* only where they fit; the demo works without them.

**Before you start**

```bash
npm run db:seed        # fresh demo data (wipes the dev database!)
npm run dev:api        # terminal 1  -> http://localhost:4000
npm run dev:web        # terminal 2  -> http://localhost:3000
```

Two browser windows (one normal, one private): **admin** and **Sara**. Logins from the seed: `admin@crm.local` / `Admin123!`, `sara@crm.local` and `omar@crm.local` / `Sales123!`. For the AI step put a real `DEEPSEEK_API_KEY` in `apps/api/.env` and restart the API. Use a 1440x900 window. Sara's own Dashboard, Leads, Deals and Tasks show only her records.

---

## 1. Login and Dashboard, as admin (1 min)

1. Open http://localhost:3000: you are redirected to `/login`. Sign in as **admin@crm.local**.
2. On **Dashboard** point at the KPI row (new leads, open deals, open pipeline value, won in range, win rate, pending and overdue tasks).
3. Click **7d**, then **90d**: the range text and the numbers change, and the range is kept in the URL. Go back to **30d**.
4. Show the two trend charts (Won revenue, New leads): hover or focus a bar and use the arrow keys; each chart also has a data table for screen readers.
5. Scroll to **Pipeline by stage**, **Leads by status** (both link into the filtered lists), **Tasks due** and the **Summary by rep** table. Pick one rep in the **Sales rep** select to filter the whole page.
   - *Talking point:* "Range-based numbers (new leads, won value, win rate) follow the range; open pipeline and task counts are snapshots of now. All of it is computed with database aggregates."

## 2. Leads: master and detail (1.5 min)

1. Click **Leads** in the sidebar. The list is on the left, the detail on the right.
2. Press `/` to jump into the search box and type a name; clear it. Click the **Qualified** status chip, then **All**.
3. Click a lead row, then press `J` and `K` to move through the list; the detail follows.
4. In the detail point at: the status button, **Next follow-up** (the soonest open task), the **Lead score** card (band and the reasons, for example "Status Qualified +30") and the three tabs **Activity**, **Tasks**, **Deals** (keys `1`, `2`, `3`).
   - *Talking point:* "The score is computed on the server from status, priority, source, recent activity, deals and tasks, and every point is explained."

## 3. Create a lead: First contact automation (1 min)

1. Click **New lead** (top right). Name `Demo Lead`, an email, **Create lead**. The detail opens and the list shows it.
2. Open the **Tasks** tab: **First contact: Demo Lead** with the **Automation** badge, due tomorrow. The Next follow-up field shows it too.
3. Click the status button, choose **Qualified**: a second task, **Follow up with qualified lead: Demo Lead** (due in 2 days), appears.
4. Change the status to Contacted and back to Qualified: no third task.
   - *Talking point:* "The task is created in the same transaction as the lead change. Idempotency is a database rule: a unique (rule, entity) row in `AutomationRun` inserted with `ON CONFLICT DO NOTHING`."
5. Back on **Activity**: choose **Call**, write "Called about pricing", **Add**.
6. On the **Tasks** tab click **Add task**: title `Send pricing sheet`, pick a due date and time, leave the assignee, **Create task**. The task shows in the list and in **Next follow-up** if it is the soonest.

## 3b. Companies and contacts (1 min)

1. Click **Companies**, **New company**: name `Demo Co`, an industry, **Create company**. Open it: its contacts, leads and deals are listed (empty for now).
2. Click **Contacts**, **New contact**: first name `Dana`, last name `Demo`, company `Demo Co`, **Create contact**.
3. Go back to `Demo Lead`, **Edit**, pick **Linked company** `Demo Co`, **Save changes**. The company name in the header is now a link, and the company page lists the lead. On the deal form (step 4) a contact can be linked the same way.
   - *Talking point:* "A contact that works at a company can only be linked together with that company; the API answers 400 for a mismatch. Archived companies and contacts cannot be linked."

## 4. Deals: stage menu, board and Won (1.5 min)

1. On the lead open **Deals**, **New deal**: title `Demo Deal`, value `5000`, **Create deal**. Click the deal link.
2. In the deal panel click the stage button (**Stage: New opportunity**) and choose **Proposal**: **Follow up on proposal** task appears in the panel.
3. Click **Deals** in the sidebar, switch **Table** to **Board**. Focus a card, press `Shift` + `Right` to move it one stage; or use the card's "Move ... to another stage" menu. Drag another card between columns.
4. Move `Demo Deal` to **Won** (stage menu or card menu): a confirmation dialog asks for an optional note, click **Mark as won**.
5. Open the deal: stage history shows every step, and a **Kick-off: Demo Deal** task exists. Open the lead: its status is now **Converted**, and the **Activity** tab shows who changed the status and when (quiet rows between the notes).
   - *Talking point:* "Board, stage menu and keyboard all call the same `PATCH /deals/:id/stage`: stage, history row, `closedAt`, note, lead conversion and the kick-off task are one transaction. Converting the lead is core logic, not a rule: it happens even if the kick-off rule is off."

## 5. Tasks (0.5 min)

1. Click **Tasks**. Tabs: **Upcoming**, **Overdue**, **All**, **Completed**. Tick the checkbox of an overdue task: it leaves Overdue and the sidebar badge count drops.

## 6. Notifications, as Sara (0.5 min)

1. As admin create a lead with Owner **Unassigned** (the form says automatic tasks go to you until it has an owner), then open it, **Edit**, set Owner to Sara, **Save changes**: its **First contact** task moves to Sara.
2. In Sara's window the bell in the top bar shows a new unread count (refresh or refocus the window). Click it, click the item: the lead opens and the item is marked read.

## 7. AI summary and email draft (1 min)

1. As Sara open a lead with notes. In the AI assistant card click **Generate summary**: summary plus follow-up suggestions.
2. Click **Draft email**, pick purpose and tone, add an instruction, generate, then **Copy**.
   - *Talking point:* "The browser calls my API, the API calls DeepSeek, so the key never reaches the browser. Email and phone are never sent; the prompt says 'say unknown instead of inventing'. Nothing is saved or sent: the rep reviews the draft."
   - Without a key the buttons show "AI assistant is not configured" (503): that is the designed failure mode.

## 8. CSV export and import (1 min)

1. On **Leads** click **Export CSV**: a file downloads with the current filters.
2. Click **Import CSV**: download the template, drop a file. The dialog shows a dry-run report; with a bad row the errors are listed and **Import** stays disabled. Fix the file, click **Import N rows**: toast, and the rows are in the list.
   - *Talking point:* "Import is all-or-nothing in one transaction; cells starting with `=`, `+`, `-`, `@` are quoted on export against CSV injection."

## 9. Automations page and command palette, as admin (0.5 min)

1. Click **Automations**: four rules with run counts. Toggle **Won deal kick-off** off and on, change a **Due in** days value; reload: it persisted.
2. Press `Ctrl K`, type part of a lead name, press `Enter`: you jump to it. In the Leads search box type a company name or part of a phone number; in Contacts type a full name such as `Olivia Evans`.
3. Open **Users**, click **Edit** on a rep: change their role (Admin / Sales rep) and **Save**. Your own row has the role field disabled.
4. In **New deal** click **Linked lead** and type: the list searches as you type (arrow keys and `Enter` work, `Esc` closes the list).

## 10. Rep versus admin, API docs (0.5 min)

1. As Sara: no **Users** or **Automations** in the sidebar, and `/users` says "Only administrators can manage users." Open one of Omar's leads by URL (copy it from the admin window): "This lead does not exist or you do not have access to it."
   - *Talking point:* "Ownership is enforced in the services. Someone else's record is a 404, not a 403, so existence is not revealed."
2. Open http://localhost:4000/api/docs: tags, **Authorize**, a documented list endpoint, the standard error body.
3. Mention the tests: `npm test` (unit), `npm run test:e2e` (API against `crm_test`) and `npm run test:browser` (Chromium drives the real UI on its own `crm_browser` database with a fake AI server; it rebuilds the API and web first).

---

## Design talking points (end)

| Topic | Point |
|---|---|
| Auth | httpOnly cookie, Next rewrites `/api` so everything is same-origin; the user is reloaded on every request so deactivation is immediate. |
| Layering | Controller (HTTP and DTOs) -> service (rules, ownership) -> Prisma; only services touch the database. |
| Ownership | `ownerScope()` in the services; other reps' records are 404. |
| Automation | Four fixed built-in rules, admin can toggle and set due days; idempotent via a unique key and `ON CONFLICT DO NOTHING`; runs in the triggering transaction. |
| Money | `Decimal(12,2)` with a CHECK >= 0, no float errors. |
| AI | Provider interface, server-side key, minimal data, validated JSON, 503/504/502 mapping, never writes records. |
| Tests | Unit, API e2e on `crm_test`, browser tests on `crm_browser`; each suite refuses to run on any other database. |
