// Display helpers: enum -> label / badge colour, dates.
import type { ActivityType, DealStage, LeadSource, LeadStatus, Priority, TaskStatus } from "./types";

export type Tone = "gray" | "green" | "red" | "blue" | "yellow" | "purple";

export const STATUS_LABEL: Record<LeadStatus, string> = {
  NEW: "New", CONTACTED: "Contacted", QUALIFIED: "Qualified", CONVERTED: "Converted", LOST: "Lost",
};
export const STATUS_TONE: Record<LeadStatus, Tone> = {
  NEW: "gray", CONTACTED: "blue", QUALIFIED: "purple", CONVERTED: "green", LOST: "red",
};
export const PRIORITY_LABEL: Record<Priority, string> = { LOW: "Low", MEDIUM: "Medium", HIGH: "High" };
export const PRIORITY_TONE: Record<Priority, Tone> = { LOW: "gray", MEDIUM: "yellow", HIGH: "red" };
export const SOURCE_LABEL: Record<LeadSource, string> = {
  WEBSITE: "Website", REFERRAL: "Referral", SOCIAL_MEDIA: "Social media", OTHER: "Other",
};
export const STAGE_LABEL: Record<DealStage, string> = {
  NEW_OPPORTUNITY: "New opportunity", IN_DISCUSSION: "In discussion", PROPOSAL: "Proposal",
  NEGOTIATION: "Negotiation", WON: "Won", LOST: "Lost",
};

/** Turn a label map into <Select> options. */
export const toOptions = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

export const formatMoney = (n: number) =>
  new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = { PENDING: "Pending", COMPLETED: "Completed", CANCELLED: "Cancelled" };
export const TASK_STATUS_TONE: Record<TaskStatus, Tone> = { PENDING: "blue", COMPLETED: "green", CANCELLED: "gray" };
export const ACTIVITY_LABEL: Record<ActivityType, string> = { NOTE: "Note", CALL: "Call", EMAIL: "Email", MEETING: "Meeting" };

/** Same rule as the API's `isOverdue`: only still-pending tasks can be overdue. */
export const isTaskOverdue = (t: { status: TaskStatus; dueDate: string }) =>
  t.status === "PENDING" && new Date(t.dueDate).getTime() < Date.now();

/** <input type="datetime-local"> works in local time without a zone: convert to/from ISO. */
const pad = (n: number) => String(n).padStart(2, "0");
export const toLocalInput = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const fromLocalInput = (v: string) => new Date(v).toISOString();
