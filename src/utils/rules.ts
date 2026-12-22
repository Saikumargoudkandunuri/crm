import {
  CallOutcomeType,
  CRMSettings,
  FollowUp,
  Lead,
  LeadStage,
  LostReason,
  PaymentEntry,
  PendingCall,
  Project,
  Role,
  SiteVisit,
  User,
} from '../types/domain';
import { buildISTDate, getISTParts } from './format';

export const OPEN_STAGES: LeadStage[] = [
  'New',
  'Contacted',
  'Quote or Visit in progress',
  'Negotiation',
];

export const CLOSED_STAGES: LeadStage[] = ['Won', 'Lost', 'Archived'];

export const LOST_REASONS: LostReason[] = [
  'Price',
  'Went elsewhere',
  'Not interested',
  'Wrong number',
  'Not serviceable',
  'Postponed',
  'Other',
];

export const COMMON_PASSWORDS = new Set([
  'password123',
  '1234567890',
  'qwerty12345',
  'admin12345',
  'welcome123',
  'metalandmore',
  'letmein123',
  'password@123',
]);

// ============================================================================
// PERMISSION MATRIX (enforced in both UI and services)
// ============================================================================

export function canEditLeadsAndLogCalls(role: Role): boolean {
  return (
    role === Role.Salesperson ||
    role === Role.Manager ||
    role === Role.CEO ||
    role === Role.Administrator
  );
}

export function canRecordPayments(role: Role): boolean {
  return (
    role === Role.Accounts ||
    role === Role.Manager ||
    role === Role.CEO ||
    role === Role.Administrator
  );
}

export function canOverridePaymentGate(role: Role): boolean {
  return role === Role.CEO || role === Role.Administrator;
}

export function canSeePaymentAmounts(role: Role): boolean {
  return role !== Role.Salesperson;
}

export function canCreateAccounts(role: Role): boolean {
  return (
    role === Role.Administrator ||
    role === Role.CEO ||
    role === Role.Manager ||
    role === Role.HR
  );
}

export function canViewReports(role: Role): boolean {
  return role === Role.Administrator || role === Role.CEO || role === Role.Manager;
}

const ROLE_LEVEL: Record<Role, number> = {
  [Role.Administrator]: 100,
  [Role.CEO]: 90,
  [Role.Manager]: 70,
  [Role.HR]: 60,
  [Role.Accounts]: 50,
  [Role.Designer]: 40,
  [Role.Salesperson]: 40,
};

export function getRoleLevel(role: Role): number {
  return ROLE_LEVEL[role];
}

export function canAssignRole(actorRole: Role, targetRole: Role): { allowed: boolean; reason?: string } {
  if (!canCreateAccounts(actorRole)) {
    return { allowed: false, reason: `${actorRole} cannot create or promote user accounts.` };
  }
  if (targetRole === Role.Administrator || targetRole === Role.CEO) {
    if (actorRole !== Role.Administrator) {
      return {
        allowed: false,
        reason: 'Only an Administrator may create or assign the Administrator or CEO role.',
      };
    }
  }
  if (getRoleLevel(targetRole) > getRoleLevel(actorRole)) {
    return {
      allowed: false,
      reason: `You cannot assign a role above your own level (${actorRole}).`,
    };
  }
  return { allowed: true };
}

export function canDeactivateUser(
  actor: User,
  target: User,
  allUsers: User[]
): { allowed: boolean; reason?: string } {
  if (!canCreateAccounts(actor.role)) {
    return { allowed: false, reason: `${actor.role} cannot deactivate users.` };
  }
  if (actor.id === target.id) {
    return { allowed: false, reason: 'You cannot deactivate your own active account.' };
  }
  if (
    (target.role === Role.Administrator || target.role === Role.CEO) &&
    actor.role !== Role.Administrator
  ) {
    return { allowed: false, reason: 'Only an Administrator can deactivate an Administrator or CEO.' };
  }
  if (target.role === Role.Administrator && target.status === 'active') {
    const activeAdmins = allUsers.filter((u) => u.role === Role.Administrator && u.status === 'active');
    if (activeAdmins.length <= 1) {
      return { allowed: false, reason: 'The last active Administrator cannot be deactivated.' };
    }
  }
  return { allowed: true };
}

// ============================================================================
// RULE 1: EVERY OPEN LEAD ALWAYS HAS A NEXT STEP OR IS CLOSED
// ============================================================================

export function isLeadOpen(stage: LeadStage): boolean {
  return OPEN_STAGES.includes(stage);
}

export function leadNeedsNextStep(lead: Lead, followUps: FollowUp[]): boolean {
  if (!isLeadOpen(lead.stage)) return false;
  if (lead.stage === 'New' && !lead.ownerId) return false;
  const hasOpenFollowUp = followUps.some((f) => f.leadId === lead.id && f.status === 'open');
  return !hasOpenFollowUp;
}

export function validateLostReason(
  reason: LostReason | undefined,
  note: string | undefined
): { valid: boolean; error?: string } {
  if (!reason) {
    return { valid: false, error: 'Please choose a Lost reason.' };
  }
  if (reason === 'Other' && (!note || note.trim().length < 10)) {
    return { valid: false, error: 'Please enter a note of at least 10 characters when choosing "Other".' };
  }
  return { valid: true };
}

// ============================================================================
// RULE 2: CALL OUTCOME VALIDATION & NO-ANSWER RETRY SCHEDULER
// ============================================================================

export function getUserPendingCall(userId: string, pendingCalls: PendingCall[]): PendingCall | undefined {
  return pendingCalls.find((c) => c.userId === userId && !c.resolved);
}

export function isPendingCallAlertable(call: PendingCall, alertMinutes: number, now: Date = new Date()): boolean {
  if (call.resolved) return false;
  const elapsedMin = (now.getTime() - new Date(call.startedAt).getTime()) / 60000;
  return elapsedMin >= alertMinutes;
}

export interface CallOutcomeValidationInput {
  outcome: CallOutcomeType;
  note: string;
  nextFollowUpAt?: string;
  quoteBasis?: 'plan' | 'site';
  quoteOwnerId?: string;
  quoteDueDate?: string;
  housePlanAttached?: boolean;
  siteVisitAssigneeId?: string;
  siteVisitDate?: string | null;
  siteVisitToBeFixedFollowUpAt?: string;
  quoteNumber?: string;
  quoteVersion?: string;
  quoteAmountRupees?: number;
  lostReason?: LostReason;
  lostNote?: string;
}

export function validateCallOutcome(input: CallOutcomeValidationInput): { valid: boolean; error?: string } {
  if (input.outcome === 'Tapped by mistake') {
    return { valid: true };
  }
  if (!input.note || input.note.trim().length < 15) {
    return {
      valid: false,
      error: `"What the customer said" note is mandatory (minimum 15 characters; currently ${input.note?.trim().length ?? 0}).`,
    };
  }
  switch (input.outcome) {
    case 'Spoke':
    case 'No answer':
    case 'Busy / call back later':
    case 'Negotiating':
      if (!input.nextFollowUpAt) {
        return { valid: false, error: 'Please select a next follow-up date and time.' };
      }
      break;
    case 'Asked for quote':
      if (!input.quoteBasis) return { valid: false, error: 'Select quote basis (plan-based or after site visit).' };
      if (!input.quoteOwnerId) return { valid: false, error: 'Select who will prepare the quotation.' };
      if (!input.quoteDueDate) return { valid: false, error: 'Select a due date for the quotation.' };
      break;
    case 'House plan received':
      if (!input.housePlanAttached) {
        return { valid: false, error: 'Please attach the house plan file or link.' };
      }
      if (!input.quoteOwnerId) return { valid: false, error: 'Select who will prepare the quotation.' };
      if (!input.quoteDueDate) return { valid: false, error: 'Select a quotation due date.' };
      break;
    case 'Site visit asked':
      if (!input.siteVisitAssigneeId) return { valid: false, error: 'Select who will do the site visit.' };
      if (!input.siteVisitDate && !input.siteVisitToBeFixedFollowUpAt) {
        return {
          valid: false,
          error: 'Pick a site visit date/time, or schedule a follow-up to fix it.',
        };
      }
      break;
    case 'Quote sent':
      if (!input.quoteNumber?.trim()) return { valid: false, error: 'Enter the quotation number.' };
      if (!input.quoteVersion?.trim()) return { valid: false, error: 'Enter the quotation version.' };
      if (!input.quoteAmountRupees || input.quoteAmountRupees <= 0) {
        return { valid: false, error: 'Enter a valid quotation amount in INR.' };
      }
      if (!input.nextFollowUpAt) return { valid: false, error: 'Schedule a follow-up after Quote sent.' };
      break;
    case 'Not interested':
    case 'Lost': {
      const check = validateLostReason(input.lostReason, input.lostNote);
      if (!check.valid) return check;
      break;
    }
    case 'Wrong number':
      break;
    case 'Won':
      break;
    case 'Other':
      if (input.note.trim().length < 20) {
        return { valid: false, error: 'For "Other", describe what happened (at least 20 characters).' };
      }
      if (!input.nextFollowUpAt) {
        return { valid: false, error: 'Schedule the next follow-up date and time.' };
      }
      break;
  }
  return { valid: true };
}

/** Suggest next retry time in IST:
 * 1st no answer: +2 hours within 10:00-19:00 IST (else next day 10:30)
 * 2nd no answer: next day 10:30 IST
 * 3rd+ no answer: +2 days 10:30 IST (and flags manager)
 */
export function suggestNoAnswerRetry(
  noAnswerCount: number,
  settings: Pick<
    CRMSettings,
    | 'noAnswerRetryHoursFirst'
    | 'noAnswerRetryHourMorning'
    | 'noAnswerRetryMinMorning'
    | 'noAnswerWorkdayStartHour'
    | 'noAnswerWorkdayEndHour'
    | 'noAnswerMaxBeforeManagerFlag'
  >,
  now: Date = new Date()
): { suggestedIso: string; label: string; flagManager: boolean } {
  const p = getISTParts(now);
  if (noAnswerCount === 0) {
    const candidate = new Date(now.getTime() + settings.noAnswerRetryHoursFirst * 3600 * 1000);
    const cp = getISTParts(candidate);
    if (
      cp.day === p.day &&
      cp.hour >= settings.noAnswerWorkdayStartHour &&
      (cp.hour < settings.noAnswerWorkdayEndHour ||
        (cp.hour === settings.noAnswerWorkdayEndHour && cp.minute === 0))
    ) {
      return {
        suggestedIso: candidate.toISOString(),
        label: `+${settings.noAnswerRetryHoursFirst}h (within IST working hours)`,
        flagManager: false,
      };
    }
    const nextMorning = buildISTDate(
      p.year,
      p.month,
      p.day + 1,
      settings.noAnswerRetryHourMorning,
      settings.noAnswerRetryMinMorning
    );
    return {
      suggestedIso: nextMorning.toISOString(),
      label: `Tomorrow ${settings.noAnswerRetryHourMorning}:${String(settings.noAnswerRetryMinMorning).padStart(2, '0')} IST`,
      flagManager: false,
    };
  }
  if (noAnswerCount === 1) {
    const nextMorning = buildISTDate(
      p.year,
      p.month,
      p.day + 1,
      settings.noAnswerRetryHourMorning,
      settings.noAnswerRetryMinMorning
    );
    return {
      suggestedIso: nextMorning.toISOString(),
      label: `Tomorrow ${settings.noAnswerRetryHourMorning}:${String(settings.noAnswerRetryMinMorning).padStart(2, '0')} IST`,
      flagManager: false,
    };
  }
  const plus2Days = buildISTDate(
    p.year,
    p.month,
    p.day + 2,
    settings.noAnswerRetryHourMorning,
    settings.noAnswerRetryMinMorning
  );
  return {
    suggestedIso: plus2Days.toISOString(),
    label: `In 2 days ${settings.noAnswerRetryHourMorning}:${String(settings.noAnswerRetryMinMorning).padStart(2, '0')} IST`,
    flagManager: noAnswerCount + 1 >= settings.noAnswerMaxBeforeManagerFlag,
  };
}

// ============================================================================
// RULE 3: SITE VISIT CONFLICTS & REASSIGNMENT CHURN
// ============================================================================

export function findSiteVisitConflict(
  assigneeId: string,
  scheduledAtIso: string | null,
  existingVisits: SiteVisit[],
  excludeVisitId?: string
): SiteVisit | undefined {
  if (!scheduledAtIso) return undefined;
  const targetMs = new Date(scheduledAtIso).getTime();
  const twoHoursMs = 2 * 3600 * 1000;
  return existingVisits.find((v) => {
    if (v.id === excludeVisitId) return false;
    if (v.assigneeId !== assigneeId) return false;
    if (v.status !== 'scheduled' || !v.scheduledAt) return false;
    return Math.abs(new Date(v.scheduledAt).getTime() - targetMs) < twoHoursMs;
  });
}

export function isReassignmentChurnFlagged(
  leadId: string,
  log: { leadId: string; at: string }[],
  now: Date = new Date()
): boolean {
  const cutoff = now.getTime() - 24 * 3600 * 1000;
  const count = log.filter((entry) => entry.leadId === leadId && new Date(entry.at).getTime() >= cutoff).length;
  return count > 3;
}

// ============================================================================
// RULE 5: QUOTATION 10x AMOUNT ANOMALY CHECK
// ============================================================================

export function isTenXAmountAnomaly(prevPaise: number | undefined, nextPaise: number): boolean {
  if (!prevPaise || prevPaise <= 0 || nextPaise <= 0) return false;
  const ratio = nextPaise / prevPaise;
  return ratio >= 10 || ratio <= 0.1;
}

// ============================================================================
// RULE 7: PROJECTS & 20% ADVANCE PAYMENT GATE (integer paise)
// ============================================================================

export function calculateProjectPaymentSummary(
  project: Project,
  payments: PaymentEntry[],
  gatePercent: number
): {
  contractValuePaise: number;
  receivedPaise: number;
  balancePaise: number;
  percentReceived: number;
  gateAmountPaise: number;
  shortfallPaise: number;
  gateMet: boolean;
} {
  const receivedPaise = payments
    .filter((p) => p.projectId === project.id)
    .reduce((sum, p) => sum + p.amountPaise, 0);
  const contractValuePaise = Math.max(0, project.contractValuePaise);
  const balancePaise = Math.max(0, contractValuePaise - receivedPaise);
  const percentReceived =
    contractValuePaise > 0 ? Math.floor((receivedPaise * 1000) / contractValuePaise) / 10 : 0;
  const gateAmountPaise = Math.ceil((contractValuePaise * gatePercent) / 100);
  const shortfallPaise = Math.max(0, gateAmountPaise - receivedPaise);
  const gateMet = receivedPaise >= gateAmountPaise || Boolean(project.gateOverride);
  return {
    contractValuePaise,
    receivedPaise,
    balancePaise,
    percentReceived,
    gateAmountPaise,
    shortfallPaise,
    gateMet,
  };
}

export function canEnterProjectStage(
  project: Project,
  targetStage: string,
  payments: PaymentEntry[],
  gatePercent: number,
  stages: string[]
): { allowed: boolean; reason?: string; shortfallPaise?: number } {
  const designInProgressIdx = stages.indexOf('Design in progress');
  const targetIdx = stages.indexOf(targetStage);
  if (designInProgressIdx === -1 || targetIdx < designInProgressIdx) {
    return { allowed: true };
  }
  const summary = calculateProjectPaymentSummary(project, payments, gatePercent);
  if (!summary.gateMet) {
    return {
      allowed: false,
      shortfallPaise: summary.shortfallPaise,
      reason: `Cannot move to "${targetStage}" until at least ${gatePercent}% advance is received (or CEO/Administrator overrides with a reason).`,
    };
  }
  return { allowed: true };
}

// ============================================================================
// RULE 8: PASSWORD STRENGTH & RATE LIMITING
// ============================================================================

export function evaluatePasswordStrength(password: string): {
  valid: boolean;
  score: number; // 0..4
  label: 'Weak' | 'Fair' | 'Good' | 'Strong';
  error?: string;
} {
  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    return {
      valid: false,
      score: 1,
      label: 'Weak',
      error: 'That password is too common. Choose a stronger password.',
    };
  }
  if (password.length < 10) {
    return {
      valid: false,
      score: 1,
      label: 'Weak',
      error: 'Password must be at least 10 characters long.',
    };
  }
  let score = 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 14) score++;
  const label = score >= 4 ? 'Strong' : score === 3 ? 'Good' : score === 2 ? 'Fair' : 'Weak';
  return { valid: true, score, label };
}

export function isQuietHoursIST(quietStart: string, quietEnd: string, now: Date = new Date()): boolean {
  const p = getISTParts(now);
  const currentMin = p.hour * 60 + p.minute;
  const [sh, sm] = quietStart.split(':').map(Number);
  const [eh, em] = quietEnd.split(':').map(Number);
  const startMin = sh * 60 + sm;
  const endMin = eh * 60 + em;
  if (startMin > endMin) {
    return currentMin >= startMin || currentMin < endMin;
  }
  return currentMin >= startMin && currentMin < endMin;
}
