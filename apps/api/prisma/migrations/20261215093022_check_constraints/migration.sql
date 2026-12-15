-- Business rules Prisma cannot express; enforced by the database itself.
ALTER TABLE "Task" ADD CONSTRAINT "task_has_parent"
  CHECK ("leadId" IS NOT NULL OR "contactId" IS NOT NULL OR "dealId" IS NOT NULL);

ALTER TABLE "Activity" ADD CONSTRAINT "activity_has_parent"
  CHECK ("leadId" IS NOT NULL OR "dealId" IS NOT NULL);

ALTER TABLE "Deal" ADD CONSTRAINT "deal_value_non_negative" CHECK ("value" >= 0);
