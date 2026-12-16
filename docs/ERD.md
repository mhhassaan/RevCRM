# RevCRM database design (ERD)

PostgreSQL schema managed by Prisma. Source of truth: [`apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma) and the migrations in [`apps/api/prisma/migrations`](../apps/api/prisma/migrations). This page mirrors them exactly.

## Entity-relationship diagram

```mermaid
erDiagram
    User ||--o{ Company : "creates"
    User ||--o{ Contact : "creates"
    User |o--o{ Lead : "owns"
    User ||--o{ Deal : "owns"
    User ||--o{ DealStageHistory : "changed by"
    User |o--o{ LeadStatusHistory : "changed by (set null)"
    User ||--o{ Task : "is assigned"
    User |o--o{ Task : "creates (null = automation)"
    User ||--o{ Activity : "writes"

    Company |o--o{ Contact : "employs"
    Company |o--o{ Lead : "linked to"
    Company |o--o{ Deal : "linked to"

    Contact |o--o{ Lead : "linked to"
    Contact |o--o{ Deal : "linked to"
    Contact |o--o{ Task : "linked to"

    Lead ||--o{ Deal : "has"
    Lead |o--o{ Task : "has"
    Lead |o--o{ Activity : "has"
    Lead ||--o{ LeadStatusHistory : "history (cascade)"

    Deal ||--o{ DealStageHistory : "history (cascade)"
    Deal |o--o{ Task : "has"
    Deal |o--o{ Activity : "has"

    User {
        uuid id PK
        string email UK "lower-cased"
        string name
        string passwordHash "bcrypt"
        Role role "default SALES_REP"
        boolean isActive "default true"
        datetime createdAt
        datetime updatedAt
    }

    Company {
        uuid id PK
        string name "indexed"
        string website "nullable"
        string industry "nullable"
        uuid createdById FK
        datetime createdAt
        datetime updatedAt
        datetime archivedAt "nullable, soft delete"
    }

    Contact {
        uuid id PK
        string firstName
        string lastName "indexed"
        string email "nullable, indexed"
        string phone "nullable"
        string jobTitle "nullable"
        uuid companyId FK "nullable, indexed"
        uuid createdById FK
        datetime createdAt
        datetime updatedAt
        datetime archivedAt "nullable, soft delete"
    }

    Lead {
        uuid id PK
        string name "indexed"
        string email "nullable, indexed"
        string phone "nullable"
        string companyName "nullable, free text"
        uuid companyId FK "nullable"
        uuid contactId FK "nullable"
        LeadSource source "default OTHER, indexed"
        LeadStatus status "default NEW, indexed"
        Priority priority "default MEDIUM"
        uuid ownerId FK "nullable, indexed"
        string notes "nullable"
        datetime archivedAt "nullable, soft delete"
        datetime createdAt
        datetime updatedAt
    }

    Deal {
        uuid id PK
        string title
        decimal value "Decimal(12,2), CHECK value >= 0"
        datetime expectedCloseDate "nullable"
        DealStage stage "default NEW_OPPORTUNITY, indexed"
        uuid leadId FK "required, indexed"
        uuid companyId FK "nullable"
        uuid contactId FK "nullable"
        uuid ownerId FK "indexed"
        datetime closedAt "nullable, indexed"
        datetime archivedAt "nullable, soft delete"
        datetime createdAt
        datetime updatedAt
    }

    DealStageHistory {
        uuid id PK
        uuid dealId FK "indexed"
        DealStage fromStage "nullable (null on creation)"
        DealStage toStage
        uuid changedById FK
        datetime changedAt
    }

    LeadStatusHistory {
        uuid id PK
        uuid leadId FK "composite index (leadId, changedAt)"
        LeadStatus fromStatus "nullable (null on creation)"
        LeadStatus toStatus
        uuid changedById FK "nullable, set null when the user is removed"
        datetime changedAt
    }

    Task {
        uuid id PK
        string title
        string description "nullable"
        datetime dueDate
        TaskStatus status "default PENDING"
        datetime completedAt "nullable"
        uuid assigneeId FK
        uuid createdById FK "nullable (null = automation)"
        TaskSource source "default MANUAL"
        uuid leadId FK "nullable"
        uuid contactId FK "nullable"
        uuid dealId FK "nullable"
        datetime createdAt
        datetime updatedAt
    }

    Activity {
        uuid id PK
        ActivityType type "default NOTE"
        string body
        uuid leadId FK "nullable, indexed"
        uuid dealId FK "nullable, indexed"
        uuid authorId FK
        datetime createdAt
    }

    AutomationRun {
        uuid id PK
        string rule "UK with entityId"
        uuid entityId "UK with rule, logical lead id (no FK)"
        uuid taskId "nullable, logical task id (no FK)"
        datetime createdAt
    }
```

Notes on reading the diagram:

- `||` = exactly one, `|o` = zero or one, `o{` = zero or many. A line such as `Lead ||--o{ Deal` reads "a deal belongs to exactly one lead; a lead has zero or many deals".
- `User` has two relationships to `Task` (`assigneeId`, required; `createdById`, optional) and `Task`/`Activity` have a database `CHECK` that they point at least at one parent (see below), which Mermaid cannot draw.
- `AutomationRun` has no foreign keys on purpose (it is a ledger of "rule X already handled entity Y"), so it appears without relationship lines. `entityId` holds a lead id and `taskId` the task it created.
- Enum types (`Role`, `LeadStatus`, ...) are listed below.

If your Markdown viewer does not render Mermaid, here is the same diagram as an image (exported with `@mermaid-js/mermaid-cli`; the image predates `LeadStatusHistory`, the Mermaid diagram above is current):

![ERD](erd.png)

## Entities

| Entity | Purpose | Notable constraints |
|---|---|---|
| **User** | A person who can sign in (admin or sales rep). Never deleted, only deactivated (`isActive = false`). | `email` unique and stored lower-cased; `passwordHash` is a bcrypt hash; role defaults to `SALES_REP`. |
| **Company** | Account/organisation in the shared directory. | `createdById` required (drives the "creator or admin may edit" rule); soft-deleted through `archivedAt`; index on `name`. |
| **Contact** | A person at a company, in the shared directory. | Optional `companyId`; `createdById` required; soft delete; indexes on `email`, `lastName`, `companyId`. |
| **Lead** | A potential customer. Core of the pipeline. | `status` / `source` / `priority` enums with defaults; `ownerId` optional (unassigned allowed); optional links to company and contact plus a free-text `companyName` as captured; soft delete; indexes on `status`, `source`, `ownerId`, `email`, `name`. |
| **Deal** | Sales opportunity attached to exactly one lead. | `leadId` and `ownerId` required; `value` is `Decimal(12,2)` with `CHECK (value >= 0)`; `closedAt` is set when the stage becomes WON/LOST and cleared if reopened; soft delete; indexes on `stage`, `ownerId`, `leadId`, `closedAt`. |
| **DealStageHistory** | Audit trail of stage changes. One row on deal creation (`fromStage` null) and one per move. | Written in the same transaction as the stage change; `onDelete: Cascade` from the deal; index on `dealId`. |
| **LeadStatusHistory** | Audit trail of lead status changes, mirroring `DealStageHistory`. One row on lead creation (`fromStatus` null), one per real status change, and one for the Won -> Converted conversion. Shown in the lead's Activity tab; it is not an `Activity`, so it never counts for the lead score. | Written in the same transaction as the change; `onDelete: Cascade` from the lead; `changedById` is nullable (`SET NULL`); composite index `(leadId, changedAt)`. |
| **Task** | Follow-up / to-do item with a due date. | `assigneeId` required; `createdById` null when created by automation; `source` MANUAL or AUTOMATION; `CHECK` that a lead, contact or deal is linked; composite index `(assigneeId, status, dueDate)` serves the upcoming / overdue lists. |
| **Activity** | Note, call, email or meeting logged against a lead or deal. | `authorId` required; `CHECK` that a lead or deal is set; indexes on `leadId` and `dealId`. Append-only (no `updatedAt`). |
| **AutomationRun** | Idempotency ledger for automations (see below). | `UNIQUE (rule, entityId)`. |

## Enums

| Enum | Values |
|---|---|
| `Role` | `ADMIN`, `SALES_REP` |
| `LeadStatus` | `NEW`, `CONTACTED`, `QUALIFIED`, `CONVERTED`, `LOST` |
| `Priority` | `LOW`, `MEDIUM`, `HIGH` |
| `LeadSource` | `WEBSITE`, `REFERRAL`, `SOCIAL_MEDIA`, `OTHER` |
| `DealStage` | `NEW_OPPORTUNITY`, `IN_DISCUSSION`, `PROPOSAL`, `NEGOTIATION`, `WON`, `LOST` |
| `TaskStatus` | `PENDING`, `COMPLETED`, `CANCELLED` |
| `ActivityType` | `NOTE`, `CALL`, `EMAIL`, `MEETING` |
| `TaskSource` | `MANUAL`, `AUTOMATION` |

## Indexes

| Table | Index | Why |
|---|---|---|
| User | unique `email` | login lookup, no duplicate accounts |
| Company | `name` | directory search / sort |
| Contact | `email`, `lastName`, `companyId` | search, sort, "contacts of a company" |
| Lead | `status`, `source`, `ownerId`, `email`, `name` | filters, owner scoping for reps, search |
| Deal | `stage`, `ownerId`, `leadId`, `closedAt` | pipeline filters, owner scoping, deals of a lead, won-in-range dashboard metrics |
| DealStageHistory | `dealId` | timeline of a deal |
| LeadStatusHistory | `(leadId, changedAt)` | status timeline of a lead, newest first |
| Task | `(assigneeId, status, dueDate)` | "my pending tasks by due date", overdue counts |
| Activity | `leadId`, `dealId` | feed of a lead / deal |
| AutomationRun | unique `(rule, entityId)` | idempotency guard |

Primary keys are UUIDs (generated by Prisma `uuid()`). Only the foreign-key columns used for lookups are indexed (Postgres does not index FK columns automatically); the rest are deliberately left out to keep writes cheap.

## CHECK constraints (raw SQL)

Defined in `apps/api/prisma/migrations/20261215093022_check_constraints/migration.sql` because Prisma's schema language cannot express them. The database itself rejects invalid rows, regardless of application bugs.

| Constraint | Table | Rule |
|---|---|---|
| `task_has_parent` | Task | `leadId IS NOT NULL OR contactId IS NOT NULL OR dealId IS NOT NULL` |
| `activity_has_parent` | Activity | `leadId IS NOT NULL OR dealId IS NOT NULL` |
| `deal_value_non_negative` | Deal | `value >= 0` |

## Foreign keys and delete rules

Every foreign key is `ON DELETE RESTRICT` (and `ON UPDATE CASCADE`), so a record that is still referenced cannot be deleted: a user, company, contact, lead or deal with dependants cannot disappear and leave dangling references. The application never hard-deletes business records anyway; it archives them (`archivedAt`).

The exceptions are `DealStageHistory.dealId` and `LeadStatusHistory.leadId`, which are `ON DELETE CASCADE`: history has no meaning without its deal or lead. `LeadStatusHistory.changedById` is `ON DELETE SET NULL` (the history stays if the user were ever removed).

## AutomationRun unique key

`UNIQUE (rule, entityId)` guarantees that an automation rule processes a given entity at most once. For the rule `LEAD_QUALIFIED_FOLLOW_UP`, `entityId` is the lead id. When a lead becomes Qualified, the service inserts the run row with `INSERT ... ON CONFLICT DO NOTHING` inside the same transaction that updates the lead. If the insert affected one row, this request owns the event and creates the follow-up task (then stores its id in `taskId`); if it affected zero rows, the event was already handled and nothing else happens. Because the uniqueness is enforced by the database, two concurrent requests cannot both create a task.

`entityId` and `taskId` deliberately have no foreign keys: the table is a generic ledger that may later serve other rules and entity types.

## Migrations and seed

- `20261215093020_init`: tables, enums, indexes, foreign keys.
- `20261215093022_check_constraints`: the three CHECK constraints above.
- `20261216092917_lead_status_history`: the `LeadStatusHistory` table (existing leads get no back-filled rows; history starts from the migration).
- Seed: `apps/api/prisma/seed.ts` (`npm run db:seed`) loads synthetic data: 3 users, companies, contacts, leads in every status, deals in every stage with history, tasks (some overdue), and activities.
