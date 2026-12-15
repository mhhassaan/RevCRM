// Shared API types (mirror the backend DTOs / Prisma enums).
export type Role = "ADMIN" | "SALES_REP";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Paginated<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

/** Error body returned by the API's global exception filter. */
export interface ApiErrorBody {
  statusCode: number;
  error: string;
  message: string | string[];
  path: string;
  timestamp: string;
}

// ---------- CRM records (Phase 2) ----------
export type LeadStatus = "NEW" | "CONTACTED" | "QUALIFIED" | "CONVERTED" | "LOST";
export type Priority = "LOW" | "MEDIUM" | "HIGH";
export type LeadSource = "WEBSITE" | "REFERRAL" | "SOCIAL_MEDIA" | "OTHER";
export type DealStage = "NEW_OPPORTUNITY" | "IN_DISCUSSION" | "PROPOSAL" | "NEGOTIATION" | "WON" | "LOST";

export interface IdName {
  id: string;
  name: string;
}

export interface UserOption extends IdName {
  role: Role;
}

export interface Lead {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  companyName: string | null;
  companyId: string | null;
  contactId: string | null;
  source: LeadSource;
  status: LeadStatus;
  priority: Priority;
  ownerId: string | null;
  notes: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  owner: IdName | null;
  company: IdName | null;
}

export interface DealSummary {
  id: string;
  title: string;
  stage: DealStage;
  value: number;
  ownerId: string;
}

export interface LeadDetail extends Lead {
  contact: { id: string; firstName: string; lastName: string; email: string | null } | null;
  deals: DealSummary[];
  activities: { id: string; type: "NOTE" | "CALL" | "EMAIL" | "MEETING"; body: string; createdAt: string; author: IdName }[];
  tasks: {
    id: string;
    title: string;
    status: "PENDING" | "COMPLETED" | "CANCELLED";
    dueDate: string;
    assignee: IdName;
  }[];
}

export interface Company {
  id: string;
  name: string;
  website: string | null;
  industry: string | null;
  createdById: string;
  archivedAt: string | null;
  createdAt: string;
  _count?: { contacts: number };
}

export interface LeadSummary {
  id: string;
  name: string;
  status: LeadStatus;
  priority: Priority;
  ownerId: string | null;
}

export interface ContactSummary {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  jobTitle: string | null;
}

export interface CompanyDetail extends Company {
  createdBy: IdName;
  contacts: ContactSummary[];
  leads: LeadSummary[];
  deals: DealSummary[];
  canEdit: boolean;
}

export interface Contact {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  jobTitle: string | null;
  companyId: string | null;
  company: IdName | null;
  createdById: string;
  archivedAt: string | null;
  createdAt: string;
}

export interface ContactDetail extends Contact {
  createdBy: IdName;
  leads: LeadSummary[];
  deals: DealSummary[];
  canEdit: boolean;
}
