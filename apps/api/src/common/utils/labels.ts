import { ActivityType, DealStage, LeadSource, LeadStatus, Priority, TaskStatus } from '@prisma/client';

/** Human-readable enum labels (same wording as the web app) used in CSV exports. */
export const STATUS_LABEL: Record<LeadStatus, string> = {
  NEW: 'New', CONTACTED: 'Contacted', QUALIFIED: 'Qualified', CONVERTED: 'Converted', LOST: 'Lost',
};
export const PRIORITY_LABEL: Record<Priority, string> = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High' };
export const SOURCE_LABEL: Record<LeadSource, string> = {
  WEBSITE: 'Website', REFERRAL: 'Referral', SOCIAL_MEDIA: 'Social media', OTHER: 'Other',
};
export const STAGE_LABEL: Record<DealStage, string> = {
  NEW_OPPORTUNITY: 'New opportunity', IN_DISCUSSION: 'In discussion', PROPOSAL: 'Proposal',
  NEGOTIATION: 'Negotiation', WON: 'Won', LOST: 'Lost',
};
export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  PENDING: 'Pending', COMPLETED: 'Completed', CANCELLED: 'Cancelled',
};
export const ACTIVITY_TYPE_LABEL: Record<ActivityType, string> = {
  NOTE: 'Note', CALL: 'Call', EMAIL: 'Email', MEETING: 'Meeting',
};
