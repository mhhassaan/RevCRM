import { Badge } from "@/components/ui";
import { PRIORITY_LABEL, PRIORITY_TONE, STAGE_LABEL, STATUS_LABEL, STATUS_TONE } from "@/lib/format";
import type { DealStage, LeadStatus, Priority } from "@/lib/types";

export const StatusBadge = ({ status }: { status: LeadStatus }) => (
  <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>
);
export const PriorityBadge = ({ priority }: { priority: Priority }) => (
  <Badge tone={PRIORITY_TONE[priority]}>{PRIORITY_LABEL[priority]}</Badge>
);
export const StageBadge = ({ stage }: { stage: DealStage }) => (
  <Badge tone={stage === "WON" ? "green" : stage === "LOST" ? "red" : "blue"}>{STAGE_LABEL[stage]}</Badge>
);
