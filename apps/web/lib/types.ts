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
  /** Workspace time zone (APP_TIMEZONE); only returned by /auth/me. */
  /** Zone used for "which day" (dashboard, due today, CSV dates). */
  timeZone?: string;
  /** workspace = APP_TIMEZONE for everyone, browser = this browser's zone, default = UTC. */
  timeZoneSource?: "workspace" | "browser" | "default";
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

// ---------- CRM records ----------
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

/** A row of GET /leads: the lead plus its computed score summary and next follow-up. */
export interface LeadListItem extends Lead {
  score: { value: number; band: ScoreBand };
  nextFollowUp: NextFollowUp | null;
}

export type ScoreBand = "HOT" | "WARM" | "COLD";
export interface NextFollowUp { taskId: string; title: string; dueDate: string; isOverdue: boolean }
export interface LeadScoreDetail { score: number; band: ScoreBand; factors: { label: string; points: number }[] }

// ---------- Deals, tasks, activities ----------
export type TaskStatus = "PENDING" | "COMPLETED" | "CANCELLED";
export type ActivityType = "NOTE" | "CALL" | "EMAIL" | "MEETING";

export interface ActivityItem {
  id: string;
  type: ActivityType;
  body: string;
  createdAt: string;
  author: IdName;
}

/** GET /activities/recent: an activity with the record it belongs to. */
export interface RecentActivity extends ActivityItem {
  lead: { id: string; name: string; companyName: string | null } | null;
  deal: { id: string; title: string } | null;
}

/** Task as embedded in lead / deal / contact detail responses. */
export interface TaskLite {
  id: string;
  title: string;
  description?: string | null;
  status: TaskStatus;
  dueDate: string;
  /** AUTOMATION = created by a rule (e.g. lead qualified), MANUAL = by a person. */
  source?: "MANUAL" | "AUTOMATION";
  assignee: IdName;
  /** Set on lead, deal and contact pages: false when this viewer may not change the task (it is assigned to someone else). */
  canUpdate?: boolean;
}

/** Task as returned by /api/tasks (list + create + update). */
export interface Task extends TaskLite {
  completedAt: string | null;
  assigneeId: string;
  isOverdue: boolean;
  lead: IdName | null;
  deal: { id: string; title: string } | null;
  contact: IdName | null; // name = "First Last"
}

export interface Deal {
  id: string;
  title: string;
  value: number;
  expectedCloseDate: string | null;
  stage: DealStage;
  leadId: string;
  companyId: string | null;
  contactId: string | null;
  ownerId: string;
  closedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  lead: IdName & { canOpen?: boolean }; // canOpen is sent on the deal detail: false when the viewer cannot open the lead
  company: IdName | null;
  owner: IdName;
}

export interface StageHistoryEntry {
  id: string;
  fromStage: DealStage | null;
  toStage: DealStage;
  changedAt: string;
  changedBy: IdName;
}

export interface DealDetail extends Deal {
  contact: { id: string; firstName: string; lastName: string; email: string | null } | null;
  history: StageHistoryEntry[];
  activities: ActivityItem[];
  tasks: TaskLite[];
}

export interface DealSummary {
  id: string;
  title: string;
  stage: DealStage;
  value: number;
  ownerId: string;
  /** Sent on the lead detail: the deal's owner, and false when the viewer cannot open the deal. */
  owner?: IdName;
  canOpen?: boolean;
}

/** One row of a lead's status history (null fromStatus = the lead was created). */
export interface LeadStatusChange {
  id: string;
  fromStatus: LeadStatus | null;
  toStatus: LeadStatus;
  changedAt: string;
  changedBy: IdName | null;
}

export interface LeadDetail extends Lead {
  score: LeadScoreDetail;
  nextFollowUp: NextFollowUp | null;
  contact: { id: string; firstName: string; lastName: string; email: string | null } | null;
  deals: DealSummary[];
  activities: ActivityItem[];
  statusHistory: LeadStatusChange[];
  tasks: TaskLite[];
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
  tasks: TaskLite[];
  leads: LeadSummary[];
  deals: DealSummary[];
  canEdit: boolean;
}

// ---------- Dashboard ----------
export interface DashboardRep {
  userId: string | null; // null = the "Unassigned" row
  name: string;
  isActive: boolean;
  leads: number;
  openDeals: number;
  openValue: number;
  wonValue: number; // in the selected range
  pendingTasks: number;
  overdueTasks: number;
}

export interface DashboardSummary {
  range: { from: string; to: string };
  scope: "all" | "owner" | "personal";
  ownerId: string | null;
  leads: { total: number; byStatus: Record<LeadStatus, number>; newInRange: number };
  deals: {
    openCount: number;
    openValue: number;
    byStage: { stage: DealStage; count: number; value: number }[];
    wonCount: number;
    wonValue: number;
    lostCount: number;
    winRate: number | null; // 0..1
  };
  tasks: { pending: number; overdue: number; dueToday: number; completedInRange: number };
  reps: DashboardRep[];
}

// ---------- Dashboard trends (GET /api/dashboard/trends) ----------
export interface TrendPoint {
  start: string; // YYYY-MM-DD (first day inside the range)
  end: string; // inclusive
  newLeads: number;
  wonCount: number;
  wonValue: number;
  lostCount: number;
}
export interface DashboardTrends {
  bucket: "day" | "week" | "month";
  points: TrendPoint[];
}

// ---------- Kanban board (GET /api/deals/board) ----------
export interface BoardCard {
  id: string;
  title: string;
  value: number;
  stage: DealStage;
  expectedCloseDate: string | null;
  closedAt: string | null;
  lead: IdName;
  company: IdName | null;
  owner: IdName;
}

export interface BoardColumn {
  stage: DealStage;
  /** Open stages: all open deals. Won/Lost: deals closed in the last 90 days. */
  count: number;
  totalValue: number;
  deals: BoardCard[];
}

export interface DealBoard {
  columns: BoardColumn[];
}

export type NotificationType = "LEAD_ASSIGNED" | "TASK_ASSIGNED" | "DEAL_STAGE_CHANGED" | "AUTOMATION_TASK_CREATED";
export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  leadId: string | null;
  dealId: string | null;
  taskId: string | null;
  actor: { id: string; name: string } | null;
  readAt: string | null;
  createdAt: string;
}

// ---------- Automation rules ----------
export interface AutomationRule {
  key: string;
  name: string;
  /** What starts it, e.g. "A deal moves to Won". */
  trigger: string;
  /** What it does, e.g. "Create a kick-off task for the deal". */
  action: string;
  enabled: boolean;
  dueInDays: number;
  defaultDueInDays: number;
  updatedAt: string | null;
  updatedBy: IdName | null;
  runCount: number;
  lastRunAt: string | null;
}
