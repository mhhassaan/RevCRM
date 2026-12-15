// Display helpers: enum -> label / badge colour, dates.
import type { DealStage, LeadSource, LeadStatus, Priority } from "./types";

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
