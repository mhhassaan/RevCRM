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

/** $1,234.50 when the amount has cents, $1,235 when it is a whole number of dollars. */
export const formatMoney = (n: number) => {
  const cents = Math.round(n * 100) % 100 !== 0;
  return new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 }).format(n);
};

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

/** Calendar day (YYYY-MM-DD) of an instant in an IANA time zone (default: the browser's). */
export function zonedDay(d: Date, timeZone?: string): string {
  const p: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d)) p[part.type] = part.value;
  return `${p.year}-${p.month}-${p.day}`;
}

/** Add whole days to a YYYY-MM-DD calendar date (no zone involved). */
export const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * Date-only values (a deal's expected close date) are stored as UTC midnight. Turn one into local midnight
 * of the same calendar day so formatDate / formatDay show that day in any browser time zone.
 */
export function dateOnly(iso: string): string {
  const d = new Date(iso);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).toISOString();
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Due dates / calendar days: Today, Tomorrow, in 3 days, 2 days ago; absolute date after a week. */
export function formatDay(iso: string, now = new Date()): string {
  const days = Math.round((startOfDay(new Date(iso)) - startOfDay(now)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  if (days > 1 && days <= 7) return `in ${days} days`;
  if (days < -1 && days >= -7) return `${-days} days ago`;
  return formatDate(iso);
}

/** Timestamps: 5 min ago, 3 hours ago, yesterday, 4 days ago; absolute date after a week. */
export function formatRelative(iso: string, now = new Date()): string {
  const ms = now.getTime() - new Date(iso).getTime();
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${plural(hours, "hour")} ago`;
  const days = Math.round((startOfDay(now) - startOfDay(new Date(iso))) / 86_400_000);
  if (days === 1) return "yesterday";
  if (days <= 7) return `${days} days ago`;
  return formatDate(iso);
}

/** Dot colours for lead statuses and deal stages (colour is never used for borders or strips). */
export const STATUS_COLOR: Record<LeadStatus, string> = {
  NEW: "#94a3b8", CONTACTED: "#3b82f6", QUALIFIED: "#10b981", CONVERTED: "#6366f1", LOST: "#f43f5e",
};
export const STAGE_COLOR: Record<DealStage, string> = {
  NEW_OPPORTUNITY: "#94a3b8", IN_DISCUSSION: "#3b82f6", PROPOSAL: "#f59e0b", NEGOTIATION: "#8b5cf6", WON: "#10b981", LOST: "#f43f5e",
};

/** Initials for avatars: "Sara Haddad" -> "SH". */
export const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

/** "Overdue, 2 days ago" / "Overdue, yesterday" for a past due date. */
export function formatOverdue(iso: string, now = new Date()): string {
  const d = formatDay(iso, now);
  return `Overdue, ${d === "Today" || d === "Yesterday" ? d.toLowerCase() : d}`;
}

export const BAND_LABEL = { HOT: "Hot", WARM: "Warm", COLD: "Cold" } as const;
export const BAND_COLOR = { HOT: "#059669", WARM: "#d97706", COLD: "#94a3b8" } as const;
export const FOLLOW_UP_LABEL = { overdue: "Overdue", due_week: "Due this week", none: "Nothing scheduled" } as const;

/** Short follow-up text for dense rows: "Overdue, 2 days ago" / "in 3 days" / "Tomorrow". */
export function formatFollowUp(iso: string, isOverdue: boolean, now = new Date()): string {
  return isOverdue ? formatOverdue(iso, now) : formatDay(iso, now);
}
