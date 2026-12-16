-- CreateTable
CREATE TABLE "AutomationRule" (
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "dueInDays" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" UUID,

    CONSTRAINT "AutomationRule_pkey" PRIMARY KEY ("key")
);

-- AddForeignKey
ALTER TABLE "AutomationRule" ADD CONSTRAINT "AutomationRule_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Business rule Prisma cannot express: the due offset is 1 to 30 days.
ALTER TABLE "AutomationRule" ADD CONSTRAINT "automation_rule_due_days_range" CHECK ("dueInDays" BETWEEN 1 AND 30);

-- The four built-in rules, all on, so a fresh deploy works without seeding.
-- (Names and descriptions live in code; keep these defaults in step with automation-rules.ts.)
INSERT INTO "AutomationRule" ("key", "enabled", "dueInDays", "updatedAt") VALUES
  ('LEAD_QUALIFIED_FOLLOW_UP', true, 2, CURRENT_TIMESTAMP),
  ('LEAD_CREATED_FIRST_CONTACT', true, 1, CURRENT_TIMESTAMP),
  ('DEAL_PROPOSAL_FOLLOW_UP', true, 3, CURRENT_TIMESTAMP),
  ('DEAL_WON_KICKOFF', true, 1, CURRENT_TIMESTAMP);
