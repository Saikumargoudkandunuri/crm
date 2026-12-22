export enum Role {
  Administrator = 'Administrator',
  CEO = 'CEO',
  Manager = 'Manager',
  HR = 'HR',
  Salesperson = 'Salesperson',
  Designer = 'Designer',
  Accounts = 'Accounts',
}

export type NotificationPermissionState = 'granted' | 'denied' | 'default';

export type LeadStage =
  | 'New'
  | 'Contacted'
  | 'Quote or Visit in progress'
  | 'Negotiation'
  | 'Won'
  | 'Lost'
  | 'Archived';

export type LeadSource =
  | 'Website popup'
  | 'Estimator'
  | 'Ninja Form'
  | 'Instagram'
  | 'Referral'
  | 'Walk-in';

export type MilestoneFlag =
  | 'House plan received'
  | 'Quote asked'
  | 'Plan-based quote sent'
  | 'Site visit asked'
  | 'Site visit scheduled'
  | 'Site visit done'
  | 'Final quote sent';

export type LostReason =
  | 'Price'
  | 'Went elsewhere'
  | 'Not interested'
  | 'Wrong number'
  | 'Not serviceable'
  | 'Postponed'
  | 'Other';

export type CallOutcomeType =
  | 'Spoke'
  | 'No answer'
  | 'Busy / call back later'
  | 'Asked for quote'
  | 'House plan received'
  | 'Site visit asked'
  | 'Quote sent'
  | 'Negotiating'
  | 'Not interested'
  | 'Wrong number'
  | 'Won'
  | 'Lost'
  | 'Other'
  | 'Tapped by mistake';

export type TimelineCategory =
  | 'Calls'
  | 'Notes'
  | 'Quotes'
  | 'Visits'
  | 'Assignments'
  | 'Files'
  | 'Payments'
  | 'System';

export type TimelineEventSource = 'web' | 'mobile' | 'system';

export type QuotationType = 'Plan-based estimate' | 'Site-based quote';

export type QuotationStatus =
  | 'Draft'
  | 'Sent'
  | 'Revised'
  | 'Accepted'
  | 'Rejected'
  | 'Expired'
  | 'Archived';

export type FileAttachmentType =
  | 'House plan / floor plan'
  | 'Site visit photo'
  | 'Design render'
  | 'Measurement sheet'
  | 'Receipt'
  | 'Other';

export type PaymentMode = 'UPI' | 'NEFT / RTGS' | 'IMPS' | 'Cheque' | 'Card' | 'Cash';

export interface User {
  id: string;
  fullName: string;
  phone: string; // normalized +91 XXXXXXXXXX
  email?: string;
  role: Role;
  team: string;
  status: 'active' | 'pending' | 'deactivated';
  avatarColor: string;
  notificationPermission: NotificationPermissionState;
  inviteToken?: string;
  inviteExpiresAt?: string;
  inviteUsed?: boolean;
  passwordHashPrototype?: string; // PROTOTYPE ONLY — never real auth
  createdAt: string;
}

export interface SessionRecord {
  id: string;
  userId: string;
  device: string;
  browser: string;
  createdAt: string;
  lastActiveAt: string;
  active: boolean;
}

export interface Customer {
  id: string;
  name: string;
  phones: string[]; // supports 2+ normalized +91 numbers
  email?: string;
  locality: string; // Hyderabad locality
  createdAt: string;
}

export interface Lead {
  id: string;
  code: string; // e.g., MM-1042
  customerId: string;
  customerName: string;
  phone: string;
  altPhone?: string;
  email?: string;
  locality: string;
  propertyType: string; // e.g. "3BHK Flat", "4BHK Villa", "Office"
  requirement: string;
  estimatedBudgetPaise: number;
  stage: LeadStage;
  source: LeadSource;
  ownerId: string | null; // null when in shared New pool or manager pool
  inManagerPool?: boolean;
  milestones: MilestoneFlag[];
  lastNote: string;
  lastNoteAt?: string;
  waitingForCustomerRevertBy?: string; // ISO date if Waiting for customer
  lostReason?: LostReason;
  lostNote?: string;
  archivedReason?: string;
  activeCallUserId?: string;
  activeCallStartedAt?: string;
  noAnswerCount: number;
  version: number; // optimistic concurrency
  createdAt: string;
  updatedAt: string;
  firstCalledAt?: string;
  acceptedQuotationId?: string;
}

export interface FollowUp {
  id: string;
  leadId: string;
  ownerId: string | null;
  dueAt: string; // ISO
  reason: string;
  status: 'open' | 'completed' | 'cancelled';
  isWaitingForCustomer?: boolean;
  createdAt: string;
  completedAt?: string;
}

export interface PendingCall {
  id: string;
  leadId: string;
  userId: string;
  userRole: Role;
  startedAt: string;
  device: 'desktop' | 'mobile';
  source: 'crm_tap' | 'outside_crm' | 'inbound';
  resolved: boolean;
  outcome?: CallOutcomeType;
  note?: string;
  resolvedAt?: string;
}

export interface SiteVisit {
  id: string;
  leadId: string;
  assigneeId: string | null;
  assignedById: string;
  scheduledAt: string | null; // null when "to be fixed"
  toBeFixedFollowUpId?: string;
  status: 'scheduled' | 'done' | 'rescheduled' | 'cancelled';
  notes?: string;
  reason?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface TimelineEvent {
  id: string;
  leadId: string;
  projectId?: string;
  actorId: string;
  actorName: string;
  actorRole: Role | 'System';
  category: TimelineCategory;
  type: string; // e.g., lead_created, call_clicked, outcome_saved, quote_uploaded, gate_override
  summary: string;
  detail?: string;
  metadata?: Record<string, string | number | boolean | null | undefined>;
  source: TimelineEventSource;
  referencesEventId?: string; // append-only corrections reference prior event
  createdAt: string;
}

export interface Quotation {
  id: string;
  leadId: string;
  customerId: string;
  quotationNumber: string; // e.g., Q-0123
  version: number; // assigned by service layer
  amountPaise: number;
  type: QuotationType;
  status: QuotationStatus;
  revisionNote?: string;
  archiveReason?: string;
  fileId?: string;
  fileName?: string;
  uploadedById: string;
  uploadedAt: string;
  isCurrent: boolean;
  supersededById?: string;
}

export interface FileRecord {
  id: string;
  leadId: string;
  customerId: string;
  quotationId?: string;
  projectId?: string;
  type: FileAttachmentType;
  name: string;
  mimeType: string;
  originalSizeBytes: number;
  storedSizeBytes: number;
  width?: number;
  height?: number;
  hash: string; // SHA-256 hex for duplicate detection
  storageKind: 'indexeddb' | 'asset' | 'svg_inline';
  assetUrl?: string; // for seeded local generated images
  thumbUrl?: string; // small preview data URL or asset URL
  uploadedById: string;
  uploadedAt: string;
  note?: string;
}

export interface PaymentEntry {
  id: string;
  projectId: string;
  amountPaise: number; // negative for reversals
  date: string; // ISO date
  mode: PaymentMode;
  reference: string;
  receiptFileId?: string;
  recordedById: string;
  recordedAt: string;
  isReversal?: boolean;
  reversesPaymentId?: string;
  reason?: string;
}

export interface GateOverride {
  id: string;
  projectId: string;
  actorId: string;
  actorRole: Role;
  reason: string;
  receivedPercentAtOverride: number;
  gatePercentAtOverride: number;
  createdAt: string;
}

export interface Project {
  id: string;
  code: string; // PRJ-201
  leadId: string;
  customerId: string;
  customerName: string;
  title: string;
  locality: string;
  acceptedQuotationId: string;
  acceptedQuotationLabel: string;
  contractValuePaise: number;
  stage: string;
  salesOwnerId: string;
  designerId?: string;
  gateOverride?: GateOverride;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export type NotificationPriority = 'critical' | 'high' | 'normal';

export type NotificationType =
  | 'new_lead'
  | 'assigned'
  | 'site_visit'
  | 'followup_due'
  | 'followup_soon'
  | 'followup_overdue'
  | 'call_outcome_pending'
  | 'quotation_uploaded'
  | 'quotation_accepted'
  | 'lead_untouched'
  | 'payment_gate_reached'
  | 'manager_alert';

export interface NotificationItem {
  id: string;
  userId: string;
  leadId?: string;
  projectId?: string;
  type: NotificationType;
  priority: NotificationPriority;
  title: string;
  body: string; // first name + short reason only, never full phone
  dedupeKey: string;
  read: boolean;
  createdAt: string;
}

export interface CRMSettings {
  pendingCallAlertMinutes: number; // default 30
  untouchedNewLeadMinutes: number; // default 15
  quoteFollowUpDefaultDays: number; // default 2
  advanceGatePercent: number; // default 20
  noAnswerRetryHoursFirst: number; // default 2
  noAnswerRetryHourMorning: number; // default 10 (10:30)
  noAnswerRetryMinMorning: number; // default 30
  noAnswerWorkdayStartHour: number; // default 10
  noAnswerWorkdayEndHour: number; // default 19
  noAnswerMaxBeforeManagerFlag: number; // default 3
  quietHoursStart: string; // "21:00"
  quietHoursEnd: string; // "08:00"
  dailyNotificationCap: number; // default 25
  projectStages: string[];
  theme: 'light' | 'dark';
  firstAdminSetupDone: boolean;
  pwaDismissed?: boolean;
}

export interface OfflineQueueItem {
  id: string;
  idempotencyKey: string;
  action: string;
  payload: unknown;
  createdAt: string;
  retries: number;
}

export interface SavedView {
  id: string;
  name: string;
  stageFilter: LeadStage | 'ALL';
  ownerFilter: string;
  sourceFilter: LeadSource | 'ALL';
}

export interface CRMDatabase {
  schemaVersion: number;
  users: User[];
  sessions: SessionRecord[];
  customers: Customer[];
  leads: Lead[];
  followUps: FollowUp[];
  pendingCalls: PendingCall[];
  siteVisits: SiteVisit[];
  timeline: TimelineEvent[];
  quotations: Quotation[];
  files: FileRecord[];
  projects: Project[];
  payments: PaymentEntry[];
  notifications: NotificationItem[];
  settings: CRMSettings;
  savedViews: SavedView[];
  offlineQueue: OfflineQueueItem[];
  otpAttemptsByPhone: Record<string, string[]>; // timestamps for 5/hr rate limit
  idempotencyKeys: string[];
  reassignmentLog: { leadId: string; at: string; fromId: string | null; toId: string | null }[];
}

export interface DemoCheckResult {
  id: number;
  title: string;
  passed: boolean;
  detail: string;
}
