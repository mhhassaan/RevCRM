import { Dot } from "@/components/ui";
import { PRIORITY_LABEL, STAGE_COLOR, STAGE_LABEL, STATUS_COLOR, STATUS_LABEL } from "@/lib/format";
import type { DealStage, LeadStatus, Priority } from "@/lib/types";

/** Status / stage / priority: a small colour dot followed by plain text (no pills, no coloured backgrounds). */
const PRIORITY_COLOR: Record<Priority, string> = { LOW: "#94a3b8", MEDIUM: "#f59e0b", HIGH: "#f43f5e" };

const DotText = ({ color, children }: { color: string; children: string }) => (
  <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-slate-700">
    <Dot color={color} />
    {children}
  </span>
);

export const StatusBadge = ({ status }: { status: LeadStatus }) => <DotText color={STATUS_COLOR[status]}>{STATUS_LABEL[status]}</DotText>;
export const PriorityBadge = ({ priority }: { priority: Priority }) => <DotText color={PRIORITY_COLOR[priority]}>{PRIORITY_LABEL[priority]}</DotText>;
export const StageBadge = ({ stage }: { stage: DealStage }) => <DotText color={STAGE_COLOR[stage]}>{STAGE_LABEL[stage]}</DotText>;
