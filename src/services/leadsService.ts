import {
  CallOutcomeType,
  Customer,
  FollowUp,
  Lead,
  LeadSource,
  LeadStage,
  LostReason,
  PendingCall,
  Role,
  SiteVisit,
  TimelineCategory,
  TimelineEvent,
  User,
} from '../types/domain';
import {
  extractPhoneDigits10,
  formatIST,
  getFirstName,
  isValidIndianPhone,
  makeId,
  normalizeIndianPhone,
} from '../utils/format';
import {
  canEditLeadsAndLogCalls,
  findSiteVisitConflict,
  getUserPendingCall,
  isLeadOpen,
  isReassignmentChurnFlagged,
  suggestNoAnswerRetry,
  validateCallOutcome,
  validateLostReason,
} from '../utils/rules';
import { notificationsService } from './notificationsService';
import { paymentsService } from './paymentsService';
import { detectDeviceSource, loadDb, mutateDb, ServiceError, simLatency } from './storage';

/**
 * BACKEND CONTRACT: leadsService
 * Handles Leads, Customers, Follow-ups, Calls (immutable + blocking outcomes),
 * Site Visits (conflict check + churn flag + optimistic locking), and Timeline.
 */

export interface CreateLeadInput {
  customerName: string;
  phone: string;
  altPhone?: string;
  email?: string;
  locality: string;
  propertyType: string;
  requirement: string;
  estimatedBudgetPaise?: number;
  source: LeadSource;
  ownerId?: string | null;
  firstFollowUpAt?: string;
  firstFollowUpReason?: string;
  createSeparateJob?: boolean;
  idempotencyKey?: string;
}

export interface CallOutcomeInput {
  pendingCallId: string;
  leadId: string;
  outcome: CallOutcomeType;
  note: string;
  nextFollowUpAt?: string;
  nextFollowUpReason?: string;
  isWaitingForCustomer?: boolean;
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

export interface FollowUpResolution {
  mode: 'next_followup' | 'won' | 'lost';
  nextFollowUpAt?: string;
  nextFollowUpReason?: string;
  isWaitingForCustomer?: boolean;
  acceptedQuotationId?: string;
  lostReason?: LostReason;
  lostNote?: string;
}

function appendEvent(
  db: ReturnType<typeof loadDb>,
  leadId: string,
  actor: Pick<User, 'id' | 'fullName' | 'role'> | 'system',
  category: TimelineCategory,
  type: string,
  summary: string,
  detail?: string,
  projectId?: string
): TimelineEvent {
  const ev: TimelineEvent = {
    id: makeId('ev'),
    leadId,
    projectId,
    actorId: actor === 'system' ? 'system' : actor.id,
    actorName: actor === 'system' ? 'System' : actor.fullName,
    actorRole: actor === 'system' ? 'System' : actor.role,
    category,
    type,
    summary,
    detail,
    source: actor === 'system' ? 'system' : detectDeviceSource(),
    createdAt: new Date().toISOString(),
  };
  db.timeline.push(ev);
  return ev;
}

export const leadsService = {
  async listLeads(): Promise<Lead[]> {
    await simLatency(15);
    return [...loadDb().leads].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  },

  async getLeadById(leadId: string): Promise<Lead | null> {
    await simLatency(10);
    return loadDb().leads.find((l) => l.id === leadId) || null;
  },

  async listCustomers(): Promise<Customer[]> {
    await simLatency(10);
    return [...loadDb().customers];
  },

  async listFollowUps(): Promise<FollowUp[]> {
    await simLatency(10);
    return [...loadDb().followUps];
  },

  async listPendingCalls(): Promise<PendingCall[]> {
    await simLatency(10);
    return [...loadDb().pendingCalls];
  },

  async listSiteVisits(): Promise<SiteVisit[]> {
    await simLatency(10);
    return [...loadDb().siteVisits];
  },

  async listTimeline(leadId: string, category?: TimelineCategory | 'ALL'): Promise<TimelineEvent[]> {
    await simLatency(10);
    const db = loadDb();
    return db.timeline
      .filter((e) => e.leadId === leadId && (!category || category === 'ALL' || e.category === category))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  async createLead(
    input: CreateLeadInput,
    actor: User
  ): Promise<{ lead: Lead; merged?: boolean; reopened?: boolean; linkedExistingCustomer?: boolean; warning?: string }> {
    if (!canEditLeadsAndLogCalls(actor.role)) {
      throw new ServiceError('PERMISSION_DENIED', `${actor.role} cannot create leads.`);
    }
    if (!input.customerName.trim()) {
      throw new ServiceError('VALIDATION_ERROR', 'Customer name is required.');
    }
    if (!isValidIndianPhone(input.phone)) {
      throw new ServiceError('VALIDATION_ERROR', 'Enter a valid 10-digit Indian mobile number (+91).');
    }

    const normPhone = normalizeIndianPhone(input.phone);
    const digits10 = extractPhoneDigits10(normPhone);
    const nowIso = new Date().toISOString();

    let resultLead!: Lead;
    let merged = false;
    let reopened = false;
    let linkedExistingCustomer = false;
    let warning: string | undefined;

    mutateDb((d) => {
      // Idempotency key prevents duplicate creates from offline queue retries
      if (input.idempotencyKey && d.idempotencyKeys.includes(input.idempotencyKey)) {
        const existing = d.leads[0];
        resultLead = existing;
        warning = 'Duplicate submission ignored via idempotency key.';
        return;
      }
      if (input.idempotencyKey) {
        d.idempotencyKeys.push(input.idempotencyKey);
      }

      // Duplicate phone detection (handles primary & alt phone)
      const existingCustomer = d.customers.find((c) =>
        c.phones.some((p) => extractPhoneDigits10(p) === digits10)
      );
      const existingLeads = existingCustomer
        ? d.leads.filter((l) => l.customerId === existingCustomer.id)
        : [];

      const openLead = existingLeads.find((l) => isLeadOpen(l.stage));
      const lostLead = existingLeads.find((l) => l.stage === 'Lost');

      // Case 1: Lost lead returning -> reopen, do NOT duplicate
      if (lostLead && !openLead && !input.createSeparateJob) {
        lostLead.stage = 'Contacted';
        lostLead.lostReason = undefined;
        lostLead.lostNote = undefined;
        lostLead.version += 1;
        lostLead.updatedAt = nowIso;
        d.followUps.push({
          id: makeId('fu'),
          leadId: lostLead.id,
          ownerId: lostLead.ownerId || actor.id,
          dueAt: input.firstFollowUpAt || new Date(Date.now() + 2 * 3600000).toISOString(),
          reason: `Customer returned via ${input.source}`,
          status: 'open',
          createdAt: nowIso,
        });
        appendEvent(
          d,
          lostLead.id,
          'system',
          'System',
          'reopened',
          `Lost lead reopened on returning inquiry (${input.source})`,
          input.requirement || undefined
        );
        resultLead = lostLead;
        reopened = true;
        warning = 'Existing Lost lead found for this phone — reopened instead of creating a duplicate.';
        return;
      }

      // Case 2: Same phone + open lead + not explicitly a different job -> merge note
      if (openLead && !input.createSeparateJob) {
        openLead.lastNote = `Merged inquiry (${input.source}): ${input.requirement || 'Customer reached out again.'}`;
        openLead.lastNoteAt = nowIso;
        openLead.version += 1;
        openLead.updatedAt = nowIso;
        appendEvent(
          d,
          openLead.id,
          actor,
          'Notes',
          'duplicate_merged',
          `Duplicate inquiry merged from ${input.source}`,
          input.requirement || undefined
        );
        resultLead = openLead;
        merged = true;
        warning = `Existing open lead (${openLead.code}) found for this phone — merged into the existing lead.`;
        return;
      }

      // Create or link customer
      let customer = existingCustomer;
      if (!customer) {
        customer = {
          id: makeId('c'),
          name: input.customerName.trim(),
          phones: [
            normPhone,
            ...(input.altPhone && isValidIndianPhone(input.altPhone)
              ? [normalizeIndianPhone(input.altPhone)]
              : []),
          ],
          email: input.email?.trim() || undefined,
          locality: input.locality.trim() || 'Hyderabad',
          createdAt: nowIso,
        };
        d.customers.push(customer);
      } else {
        linkedExistingCustomer = true;
      }

      const ownerId = input.ownerId === undefined ? null : input.ownerId;
      const stage: LeadStage = ownerId ? 'Contacted' : 'New';
      const lead: Lead = {
        id: makeId('l'),
        code: `MM-${1001 + d.leads.length}`,
        customerId: customer.id,
        customerName: input.customerName.trim(),
        phone: normPhone,
        altPhone:
          input.altPhone && isValidIndianPhone(input.altPhone)
            ? normalizeIndianPhone(input.altPhone)
            : undefined,
        email: input.email?.trim() || undefined,
        locality: input.locality.trim() || 'Hyderabad',
        propertyType: input.propertyType || '3BHK Flat',
        requirement: input.requirement.trim() || 'Full home interiors',
        estimatedBudgetPaise: input.estimatedBudgetPaise ?? 120000000,
        stage,
        source: input.source,
        ownerId,
        milestones: [],
        lastNote: `New lead from ${input.source}.`,
        noAnswerCount: 0,
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      d.leads.unshift(lead);
      appendEvent(
        d,
        lead.id,
        'system',
        'System',
        'lead_created',
        `Lead created from ${input.source}`,
        `${lead.propertyType} · ${lead.locality}${linkedExistingCustomer ? ' (linked to existing customer)' : ''}`
      );

      // If assigned to an owner, create initial follow-up to satisfy Rule 1
      if (ownerId) {
        d.followUps.push({
          id: makeId('fu'),
          leadId: lead.id,
          ownerId,
          dueAt: input.firstFollowUpAt || new Date(Date.now() + 2 * 3600000).toISOString(),
          reason: input.firstFollowUpReason || 'First introduction call',
          status: 'open',
          createdAt: nowIso,
        });
      } else {
        // Notify managers of New lead in pool
        d.users
          .filter((u) => u.status === 'active' && u.role === Role.Manager)
          .forEach((m) => {
            notificationsService.pushSync({
              userId: m.id,
              leadId: lead.id,
              type: 'new_lead',
              priority: 'normal',
              title: 'New lead in shared pool',
              body: `${getFirstName(lead.customerName)} (${lead.locality}) via ${lead.source}.`,
              dedupeKey: `new_lead:${lead.id}:${m.id}`,
            });
          });
      }

      resultLead = lead;
    });

    return { lead: resultLead, merged, reopened, linkedExistingCustomer, warning };
  },

  async claimLead(leadId: string, actor: User, expectedVersion: number): Promise<Lead> {
    if (!canEditLeadsAndLogCalls(actor.role)) {
      throw new ServiceError('PERMISSION_DENIED', `${actor.role} cannot claim leads.`);
    }
    let claimed!: Lead;
    mutateDb((d) => {
      const lead = d.leads.find((l) => l.id === leadId);
      if (!lead) throw new ServiceError('NOT_FOUND', 'Lead not found.');
      if (lead.ownerId && lead.ownerId !== actor.id) {
        const owner = d.users.find((u) => u.id === lead.ownerId);
        throw new ServiceError(
          'VERSION_CONFLICT',
          `Already claimed by ${owner?.fullName || 'another teammate'}.`
        );
      }
      if (lead.version !== expectedVersion) {
        throw new ServiceError('VERSION_CONFLICT', 'This lead was just updated by someone else. Refreshing.');
      }
      const nowIso = new Date().toISOString();
      lead.ownerId = actor.id;
      lead.inManagerPool = false;
      if (lead.stage === 'New') lead.stage = 'Contacted';
      lead.version += 1;
      lead.updatedAt = nowIso;
      if (!d.followUps.some((f) => f.leadId === lead.id && f.status === 'open')) {
        d.followUps.push({
          id: makeId('fu'),
          leadId: lead.id,
          ownerId: actor.id,
          dueAt: new Date(Date.now() + 2 * 3600000).toISOString(),
          reason: 'Initial discovery call',
          status: 'open',
          createdAt: nowIso,
        });
      }
      appendEvent(d, lead.id, actor, 'Assignments', 'lead_claimed', `${actor.fullName} claimed lead from New pool`);
      claimed = { ...lead };
    });
    return claimed;
  },

  /** RULE 2: Applies to EVERY role, including CEO and Administrator! */
  async startCall(
    leadId: string,
    actor: User,
    source: 'crm_tap' | 'outside_crm' | 'inbound' = 'crm_tap'
  ): Promise<{ pendingCall: PendingCall; concurrentCallerWarning?: string }> {
    await simLatency(15);
    const db = loadDb();

    // Block starting another call while actor has ANY unresolved call outcome
    const existingPending = getUserPendingCall(actor.id, db.pendingCalls);
    if (existingPending) {
      const pendingLead = db.leads.find((l) => l.id === existingPending.leadId);
      throw new ServiceError(
        'CALL_OUTCOME_PENDING',
        `You must log the outcome of your previous call with ${pendingLead?.customerName || 'a customer'} before starting another call.`,
        { pendingCallId: existingPending.id, pendingLeadId: existingPending.leadId }
      );
    }

    const lead = db.leads.find((l) => l.id === leadId);
    if (!lead) throw new ServiceError('NOT_FOUND', 'Lead not found.');

    let concurrentCallerWarning: string | undefined;
    if (lead.activeCallUserId && lead.activeCallUserId !== actor.id) {
      const other = db.users.find((u) => u.id === lead.activeCallUserId);
      const startedMs = lead.activeCallStartedAt ? new Date(lead.activeCallStartedAt).getTime() : 0;
      if (Date.now() - startedMs < 10 * 60000) {
        concurrentCallerWarning = `Heads up: ${other?.fullName || 'another teammate'} is calling this lead right now.`;
      }
    }

    const nowIso = new Date().toISOString();
    const pendingCall: PendingCall = {
      id: makeId('pc'),
      leadId,
      userId: actor.id,
      userRole: actor.role,
      startedAt: nowIso,
      device: detectDeviceSource() === 'mobile' ? 'mobile' : 'desktop',
      source,
      resolved: false,
    };

    mutateDb((d) => {
      d.pendingCalls.unshift(pendingCall);
      const l = d.leads.find((x) => x.id === leadId)!;
      l.activeCallUserId = actor.id;
      l.activeCallStartedAt = nowIso;
      if (!l.firstCalledAt) l.firstCalledAt = nowIso;
      l.updatedAt = nowIso;
      appendEvent(
        d,
        leadId,
        actor,
        'Calls',
        'call_clicked',
        source === 'outside_crm'
          ? 'Call logged (made outside CRM)'
          : source === 'inbound'
            ? 'Inbound call received from customer'
            : 'Call clicked (outcome pending)',
        `Device: ${pendingCall.device} · IST: ${formatIST(nowIso)}`
      );
    });

    return { pendingCall, concurrentCallerWarning };
  },

  async resolveCallOutcome(
    input: CallOutcomeInput,
    actor: User
  ): Promise<{ lead: Lead; followUp?: FollowUp; siteVisit?: SiteVisit }> {
    const validation = validateCallOutcome(input);
    if (!validation.valid) {
      throw new ServiceError('VALIDATION_ERROR', validation.error || 'Outcome fields incomplete.');
    }

    let updatedLead!: Lead;
    let createdFollowUp: FollowUp | undefined;
    let createdVisit: SiteVisit | undefined;
    const nowIso = new Date().toISOString();

    mutateDb((d) => {
      const pc = d.pendingCalls.find((c) => c.id === input.pendingCallId);
      if (!pc) throw new ServiceError('NOT_FOUND', 'Pending call record not found.');
      const lead = d.leads.find((l) => l.id === input.leadId);
      if (!lead) throw new ServiceError('NOT_FOUND', 'Lead not found.');

      pc.resolved = true;
      pc.outcome = input.outcome;
      pc.note = input.note.trim();
      pc.resolvedAt = nowIso;
      if (lead.activeCallUserId === actor.id) {
        lead.activeCallUserId = undefined;
        lead.activeCallStartedAt = undefined;
      }

      if (input.outcome === 'Tapped by mistake') {
        appendEvent(
          d,
          lead.id,
          actor,
          'Calls',
          'call_mistake',
          'Call marked "Tapped by mistake"',
          input.note.trim() || 'Accidental tap logged and counted.',
          undefined
        );
        lead.updatedAt = nowIso;
        updatedLead = { ...lead };
        return;
      }

      lead.lastNote = input.note.trim();
      lead.lastNoteAt = nowIso;
      if (lead.stage === 'New') {
        lead.stage = 'Contacted';
        if (!lead.ownerId) lead.ownerId = actor.id;
      }

      // Close prior open follow-ups if replaced by new one
      const closeOldAndAdd = (dueAt: string, reason: string, isWaiting?: boolean, ownerId?: string) => {
        d.followUps.forEach((f) => {
          if (f.leadId === lead.id && f.status === 'open') {
            f.status = 'completed';
            f.completedAt = nowIso;
          }
        });
        const fu: FollowUp = {
          id: makeId('fu'),
          leadId: lead.id,
          ownerId: ownerId || lead.ownerId || actor.id,
          dueAt,
          reason,
          status: 'open',
          isWaitingForCustomer: isWaiting,
          createdAt: nowIso,
        };
        d.followUps.push(fu);
        if (isWaiting) lead.waitingForCustomerRevertBy = dueAt;
        else lead.waitingForCustomerRevertBy = undefined;
        createdFollowUp = fu;
      };

      switch (input.outcome) {
        case 'No answer': {
          const retry = suggestNoAnswerRetry(lead.noAnswerCount, d.settings);
          lead.noAnswerCount += 1;
          closeOldAndAdd(input.nextFollowUpAt || retry.suggestedIso, 'No answer retry call');
          if (retry.flagManager) {
            d.users
              .filter((u) => u.status === 'active' && u.role === Role.Manager)
              .forEach((m) => {
                notificationsService.pushSync({
                  userId: m.id,
                  leadId: lead.id,
                  type: 'manager_alert',
                  priority: 'high',
                  title: `${lead.noAnswerCount}x No answer`,
                  body: `${getFirstName(lead.customerName)} unreachable after multiple retries.`,
                  dedupeKey: `no_ans:${lead.id}:${lead.noAnswerCount}`,
                });
              });
          }
          break;
        }
        case 'Spoke':
        case 'Busy / call back later':
        case 'Negotiating':
        case 'Other':
          if (input.outcome === 'Negotiating') lead.stage = 'Negotiation';
          closeOldAndAdd(
            input.nextFollowUpAt!,
            input.nextFollowUpReason || `Follow up (${input.outcome})`,
            input.isWaitingForCustomer
          );
          break;
        case 'Asked for quote':
          lead.stage = 'Quote or Visit in progress';
          if (!lead.milestones.includes('Quote asked')) lead.milestones.push('Quote asked');
          closeOldAndAdd(
            input.quoteDueDate!,
            `Prepare ${input.quoteBasis === 'site' ? 'site-based' : 'plan-based'} quote`,
            false,
            input.quoteOwnerId
          );
          break;
        case 'House plan received':
          lead.stage = 'Quote or Visit in progress';
          if (!lead.milestones.includes('House plan received')) lead.milestones.push('House plan received');
          closeOldAndAdd(input.quoteDueDate!, 'Prepare plan-based quote from house plan', false, input.quoteOwnerId);
          break;
        case 'Site visit asked': {
          lead.stage = 'Quote or Visit in progress';
          if (!lead.milestones.includes('Site visit asked')) lead.milestones.push('Site visit asked');
          if (input.siteVisitDate && !lead.milestones.includes('Site visit scheduled')) {
            lead.milestones.push('Site visit scheduled');
          }
          const sv: SiteVisit = {
            id: makeId('sv'),
            leadId: lead.id,
            assigneeId: input.siteVisitAssigneeId || actor.id,
            assignedById: actor.id,
            scheduledAt: input.siteVisitDate || null,
            status: 'scheduled',
            notes: input.note.trim(),
            version: 1,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          d.siteVisits.unshift(sv);
          createdVisit = sv;
          const fuDate = input.siteVisitDate || input.siteVisitToBeFixedFollowUpAt!;
          closeOldAndAdd(
            fuDate,
            input.siteVisitDate ? 'Site visit scheduled' : 'Fix site visit date & time',
            false,
            sv.assigneeId || actor.id
          );
          break;
        }
        case 'Quote sent':
          lead.stage = 'Quote or Visit in progress';
          closeOldAndAdd(
            input.nextFollowUpAt!,
            `Follow up on quote ${input.quoteNumber} ${input.quoteVersion}`
          );
          break;
        case 'Not interested':
        case 'Lost':
          lead.stage = 'Lost';
          lead.lostReason = input.lostReason;
          lead.lostNote = input.lostNote?.trim();
          d.followUps.forEach((f) => {
            if (f.leadId === lead.id && f.status === 'open') f.status = 'cancelled';
          });
          break;
        case 'Wrong number':
          lead.stage = 'Lost';
          lead.lostReason = 'Wrong number';
          lead.lostNote = input.note.trim();
          d.followUps.forEach((f) => {
            if (f.leadId === lead.id && f.status === 'open') f.status = 'cancelled';
          });
          break;
        case 'Won':
          // Won also goes through accepted quotation check in UI / stage change
          break;
      }

      lead.version += 1;
      lead.updatedAt = nowIso;

      appendEvent(
        d,
        lead.id,
        actor,
        'Calls',
        'outcome_saved',
        `Call outcome: ${input.outcome}`,
        input.note.trim()
      );
      updatedLead = { ...lead };
    });

    return { lead: updatedLead, followUp: createdFollowUp, siteVisit: createdVisit };
  },

  async completeFollowUp(
    followUpId: string,
    resolution: FollowUpResolution,
    actor: User
  ): Promise<{ lead: Lead; nextFollowUp?: FollowUp }> {
    const db = loadDb();
    const pending = getUserPendingCall(actor.id, db.pendingCalls);
    if (pending && resolution.mode !== 'next_followup') {
      throw new ServiceError(
        'CALL_OUTCOME_PENDING',
        'Resolve your pending call outcome before closing a lead.'
      );
    }

    if (resolution.mode === 'next_followup' && !resolution.nextFollowUpAt) {
      throw new ServiceError(
        'VALIDATION_ERROR',
        'Rule 1: You must schedule the next follow-up (or mark Won / Lost) to complete this follow-up.'
      );
    }
    if (resolution.mode === 'lost') {
      const check = validateLostReason(resolution.lostReason, resolution.lostNote);
      if (!check.valid) throw new ServiceError('VALIDATION_ERROR', check.error || 'Lost reason required.');
    }

    let updatedLead!: Lead;
    let nextFollowUp: FollowUp | undefined;
    const nowIso = new Date().toISOString();

    if (resolution.mode === 'won') {
      const fu = db.followUps.find((x) => x.id === followUpId);
      if (!fu) throw new ServiceError('NOT_FOUND', 'Follow-up not found.');
      const qId =
        resolution.acceptedQuotationId ||
        db.leads.find((l) => l.id === fu.leadId)?.acceptedQuotationId;
      if (!qId) {
        throw new ServiceError(
          'VALIDATION_ERROR',
          'Select an accepted quotation version to mark this lead Won.'
        );
      }
      await paymentsService.createProjectFromWonLead(fu.leadId, qId, actor);
      updatedLead = (await this.getLeadById(fu.leadId))!;
      return { lead: updatedLead };
    }

    mutateDb((d) => {
      const fu = d.followUps.find((x) => x.id === followUpId);
      if (!fu) throw new ServiceError('NOT_FOUND', 'Follow-up not found.');
      const lead = d.leads.find((l) => l.id === fu.leadId)!;
      fu.status = 'completed';
      fu.completedAt = nowIso;

      if (resolution.mode === 'next_followup') {
        nextFollowUp = {
          id: makeId('fu'),
          leadId: lead.id,
          ownerId: lead.ownerId || actor.id,
          dueAt: resolution.nextFollowUpAt!,
          reason: resolution.nextFollowUpReason?.trim() || 'Follow-up call',
          status: 'open',
          isWaitingForCustomer: resolution.isWaitingForCustomer,
          createdAt: nowIso,
        };
        d.followUps.push(nextFollowUp);
        lead.waitingForCustomerRevertBy = resolution.isWaitingForCustomer
          ? resolution.nextFollowUpAt
          : undefined;
        appendEvent(
          d,
          lead.id,
          actor,
          'Notes',
          'followup_created',
          `Follow-up completed & next scheduled: ${formatIST(resolution.nextFollowUpAt!)}`,
          nextFollowUp.reason
        );
      } else if (resolution.mode === 'lost') {
        lead.stage = 'Lost';
        lead.lostReason = resolution.lostReason;
        lead.lostNote = resolution.lostNote?.trim();
        d.followUps.forEach((f) => {
          if (f.leadId === lead.id && f.status === 'open') f.status = 'cancelled';
        });
        appendEvent(
          d,
          lead.id,
          actor,
          'System',
          'lead_lost',
          `Lead marked Lost: ${resolution.lostReason}`,
          resolution.lostNote?.trim()
        );
      }
      lead.version += 1;
      lead.updatedAt = nowIso;
      updatedLead = { ...lead };
    });

    return { lead: updatedLead, nextFollowUp };
  },

  async createFollowUp(
    input: {
      leadId: string;
      ownerId?: string | null;
      dueAt: string;
      reason: string;
      isWaitingForCustomer?: boolean;
    },
    actor: User
  ): Promise<FollowUp> {
    if (!canEditLeadsAndLogCalls(actor.role)) {
      throw new ServiceError('PERMISSION_DENIED', `${actor.role} cannot schedule follow-ups.`);
    }
    if (!input.dueAt) throw new ServiceError('VALIDATION_ERROR', 'Date and time required.');
    let created!: FollowUp;
    mutateDb((d) => {
      const lead = d.leads.find((l) => l.id === input.leadId);
      if (!lead) throw new ServiceError('NOT_FOUND', 'Lead not found.');
      const nowIso = new Date().toISOString();
      created = {
        id: makeId('fu'),
        leadId: lead.id,
        ownerId: input.ownerId ?? lead.ownerId ?? actor.id,
        dueAt: input.dueAt,
        reason: input.reason.trim() || 'Follow-up',
        status: 'open',
        isWaitingForCustomer: input.isWaitingForCustomer,
        createdAt: nowIso,
      };
      d.followUps.push(created);
      if (input.isWaitingForCustomer) {
        lead.waitingForCustomerRevertBy = input.dueAt;
      }
      lead.inManagerPool = false;
      lead.updatedAt = nowIso;
      appendEvent(
        d,
        lead.id,
        actor,
        'Notes',
        'followup_created',
        `${input.isWaitingForCustomer ? 'Waiting for customer (revert by)' : 'Follow-up scheduled'}: ${formatIST(input.dueAt)}`,
        created.reason
      );
    });
    return created;
  },

  async changeLeadStage(
    leadId: string,
    newStage: LeadStage,
    actor: User,
    opts?: {
      lostReason?: LostReason;
      lostNote?: string;
      archivedReason?: string;
      nextFollowUpAt?: string;
      nextFollowUpReason?: string;
      acceptedQuotationId?: string;
      expectedVersion?: number;
    }
  ): Promise<Lead> {
    if (!canEditLeadsAndLogCalls(actor.role)) {
      throw new ServiceError('PERMISSION_DENIED', `${actor.role} cannot change lead stages.`);
    }
    const db = loadDb();
    const pending = getUserPendingCall(actor.id, db.pendingCalls);
    if (pending && (newStage === 'Won' || newStage === 'Lost' || newStage === 'Archived')) {
      throw new ServiceError(
        'CALL_OUTCOME_PENDING',
        'Resolve your pending call outcome before closing any lead.'
      );
    }

    if (newStage === 'Lost') {
      const check = validateLostReason(opts?.lostReason, opts?.lostNote);
      if (!check.valid) throw new ServiceError('VALIDATION_ERROR', check.error || 'Lost reason required.');
    }
    if (newStage === 'Archived' && (!opts?.archivedReason || opts.archivedReason.trim().length < 5)) {
      throw new ServiceError('VALIDATION_ERROR', 'Archiving requires a short reason.');
    }

    if (newStage === 'Won') {
      const qId = opts?.acceptedQuotationId || db.leads.find((l) => l.id === leadId)?.acceptedQuotationId;
      if (!qId) {
        throw new ServiceError(
          'VALIDATION_ERROR',
          'Won requires an accepted quotation version. Accept a quote first.'
        );
      }
      await paymentsService.createProjectFromWonLead(leadId, qId, actor);
      return (await this.getLeadById(leadId))!;
    }

    let updated!: Lead;
    mutateDb((d) => {
      const lead = d.leads.find((l) => l.id === leadId);
      if (!lead) throw new ServiceError('NOT_FOUND', 'Lead not found.');
      if (opts?.expectedVersion !== undefined && lead.version !== opts.expectedVersion) {
        throw new ServiceError('VERSION_CONFLICT', 'This lead was already changed by someone else.');
      }

      // Rule 1 enforcement for open stages
      if (isLeadOpen(newStage) && newStage !== 'New') {
        const hasOpen = d.followUps.some((f) => f.leadId === lead.id && f.status === 'open');
        if (!hasOpen && !opts?.nextFollowUpAt) {
          throw new ServiceError(
            'VALIDATION_ERROR',
            'Rule 1: An open lead must have an open follow-up date and time.'
          );
        }
        if (opts?.nextFollowUpAt) {
          d.followUps.push({
            id: makeId('fu'),
            leadId: lead.id,
            ownerId: lead.ownerId || actor.id,
            dueAt: opts.nextFollowUpAt,
            reason: opts.nextFollowUpReason || `Stage moved to ${newStage}`,
            status: 'open',
            createdAt: new Date().toISOString(),
          });
        }
      }

      const oldStage = lead.stage;
      lead.stage = newStage;
      lead.version += 1;
      lead.updatedAt = new Date().toISOString();

      if (newStage === 'Lost') {
        lead.lostReason = opts?.lostReason;
        lead.lostNote = opts?.lostNote?.trim();
        d.followUps.forEach((f) => {
          if (f.leadId === lead.id && f.status === 'open') f.status = 'cancelled';
        });
        appendEvent(d, lead.id, actor, 'System', 'lead_lost', `Stage: ${oldStage} → Lost (${opts?.lostReason})`, opts?.lostNote);
      } else if (newStage === 'Archived') {
        lead.archivedReason = opts?.archivedReason?.trim();
        d.followUps.forEach((f) => {
          if (f.leadId === lead.id && f.status === 'open') f.status = 'cancelled';
        });
        appendEvent(d, lead.id, actor, 'System', 'lead_archived', `Archived lead`, opts?.archivedReason);
      } else {
        appendEvent(d, lead.id, actor, 'System', 'stage_changed', `Stage changed: ${oldStage} → ${newStage}`);
      }
      updated = { ...lead };
    });
    return updated;
  },

  async reopenLead(
    leadId: string,
    reason: string,
    nextFollowUpAt: string,
    actor: User
  ): Promise<Lead> {
    if (!nextFollowUpAt) throw new ServiceError('VALIDATION_ERROR', 'Schedule a follow-up when reopening a Lost lead.');
    let updated!: Lead;
    mutateDb((d) => {
      const lead = d.leads.find((l) => l.id === leadId);
      if (!lead) throw new ServiceError('NOT_FOUND', 'Lead not found.');
      const nowIso = new Date().toISOString();
      lead.stage = 'Contacted';
      lead.lostReason = undefined;
      lead.lostNote = undefined;
      lead.version += 1;
      lead.updatedAt = nowIso;
      d.followUps.push({
        id: makeId('fu'),
        leadId: lead.id,
        ownerId: lead.ownerId || actor.id,
        dueAt: nextFollowUpAt,
        reason: `Reopened: ${reason.trim() || 'Follow-up after reopen'}`,
        status: 'open',
        createdAt: nowIso,
      });
      appendEvent(d, lead.id, actor, 'System', 'reopened', 'Lead reopened from Lost', reason.trim() || undefined);
      updated = { ...lead };
    });
    return updated;
  },

  /** Anyone can assign or reassign leads & site visits to anyone (including themselves). Logged + version checked. */
  async reassignLeadOwner(
    leadId: string,
    newOwnerId: string | null,
    reason: string,
    actor: User,
    expectedVersion?: number
  ): Promise<{ lead: Lead; churnFlagged: boolean }> {
    let updated!: Lead;
    let churnFlagged = false;
    mutateDb((d) => {
      const lead = d.leads.find((l) => l.id === leadId);
      if (!lead) throw new ServiceError('NOT_FOUND', 'Lead not found.');
      if (expectedVersion !== undefined && lead.version !== expectedVersion) {
        const lastEv = [...d.timeline]
          .reverse()
          .find((e) => e.leadId === leadId && e.category === 'Assignments');
        throw new ServiceError(
          'VERSION_CONFLICT',
          `Already changed by ${lastEv?.actorName || 'another teammate'}. Reload to see the latest assignment.`
        );
      }
      const fromUser = d.users.find((u) => u.id === lead.ownerId);
      const toUser = d.users.find((u) => u.id === newOwnerId);
      const oldOwnerId = lead.ownerId;
      const nowIso = new Date().toISOString();
      lead.ownerId = newOwnerId;
      lead.inManagerPool = newOwnerId === null;
      lead.version += 1;
      lead.updatedAt = nowIso;
      d.reassignmentLog.push({ leadId, at: nowIso, fromId: oldOwnerId, toId: newOwnerId });
      churnFlagged = isReassignmentChurnFlagged(leadId, d.reassignmentLog);

      appendEvent(
        d,
        leadId,
        actor,
        'Assignments',
        oldOwnerId === null ? 'lead_assigned' : 'lead_reassigned',
        `${fromUser?.fullName || 'Pool'} → ${toUser?.fullName || 'Manager Pool'}`,
        [reason.trim(), churnFlagged ? 'Flagged: >3 reassignments in 24h' : ''].filter(Boolean).join(' · ') || undefined
      );

      if (newOwnerId && newOwnerId !== actor.id) {
        notificationsService.pushSync({
          userId: newOwnerId,
          leadId,
          type: 'assigned',
          priority: 'high',
          title: 'Lead assigned to you',
          body: `${getFirstName(lead.customerName)} (${lead.locality}) assigned by ${getFirstName(actor.fullName)}.`,
          dedupeKey: `assign:${leadId}:${newOwnerId}:${lead.version}`,
        });
      }
      if (churnFlagged) {
        d.users
          .filter((u) => u.status === 'active' && u.role === Role.Manager)
          .forEach((m) => {
            notificationsService.pushSync({
              userId: m.id,
              leadId,
              type: 'manager_alert',
              priority: 'high',
              title: 'Reassignment churn flag',
              body: `${getFirstName(lead.customerName)} reassigned >3 times in 24 hours.`,
              dedupeKey: `churn:${leadId}:${m.id}:${new Date().toISOString().slice(0, 13)}`,
            });
          });
      }
      updated = { ...lead };
    });
    return { lead: updated, churnFlagged };
  },

  async assignSiteVisit(
    input: {
      leadId: string;
      assigneeId: string;
      scheduledAt: string | null;
      toBeFixedFollowUpAt?: string;
      reason?: string;
      notes?: string;
    },
    actor: User
  ): Promise<{ siteVisit: SiteVisit; conflictWarning?: string; churnFlagged: boolean }> {
    if (!input.scheduledAt && !input.toBeFixedFollowUpAt) {
      throw new ServiceError(
        'VALIDATION_ERROR',
        '"To be fixed" site visit requires a follow-up date to fix it.'
      );
    }
    let siteVisit!: SiteVisit;
    let conflictWarning: string | undefined;
    let churnFlagged = false;
    const nowIso = new Date().toISOString();

    mutateDb((d) => {
      const lead = d.leads.find((l) => l.id === input.leadId);
      if (!lead) throw new ServiceError('NOT_FOUND', 'Lead not found.');
      const assignee = d.users.find((u) => u.id === input.assigneeId);

      const conflict = findSiteVisitConflict(input.assigneeId, input.scheduledAt, d.siteVisits);
      if (conflict) {
        const conflictLead = d.leads.find((l) => l.id === conflict.leadId);
        conflictWarning = `Schedule warning: ${assignee?.fullName || 'Assignee'} already has a site visit (${conflictLead?.customerName || 'Lead'}) within 2 hours (${formatIST(conflict.scheduledAt!)}).`;
      }

      siteVisit = {
        id: makeId('sv'),
        leadId: lead.id,
        assigneeId: input.assigneeId,
        assignedById: actor.id,
        scheduledAt: input.scheduledAt,
        status: 'scheduled',
        notes: input.notes?.trim() || undefined,
        reason: input.reason?.trim() || undefined,
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      d.siteVisits.unshift(siteVisit);

      if (!lead.milestones.includes('Site visit asked')) lead.milestones.push('Site visit asked');
      if (input.scheduledAt && !lead.milestones.includes('Site visit scheduled')) {
        lead.milestones.push('Site visit scheduled');
      }
      if (lead.stage === 'New' || lead.stage === 'Contacted') {
        lead.stage = 'Quote or Visit in progress';
      }
      if (!input.scheduledAt && input.toBeFixedFollowUpAt) {
        d.followUps.push({
          id: makeId('fu'),
          leadId: lead.id,
          ownerId: input.assigneeId,
          dueAt: input.toBeFixedFollowUpAt,
          reason: 'Fix site visit date and time',
          status: 'open',
          createdAt: nowIso,
        });
      }
      d.reassignmentLog.push({ leadId: lead.id, at: nowIso, fromId: null, toId: input.assigneeId });
      churnFlagged = isReassignmentChurnFlagged(lead.id, d.reassignmentLog);

      appendEvent(
        d,
        lead.id,
        actor,
        'Visits',
        'site_visit_assigned',
        `Site visit assigned to ${assignee?.fullName || 'staff'}${input.scheduledAt ? ` (${formatIST(input.scheduledAt)})` : ' (date to be fixed)'}`,
        [input.reason, conflictWarning].filter(Boolean).join(' · ') || undefined
      );

      if (input.assigneeId !== actor.id) {
        notificationsService.pushSync({
          userId: input.assigneeId,
          leadId: lead.id,
          type: 'site_visit',
          priority: 'high',
          title: 'Site visit assigned',
          body: `${getFirstName(lead.customerName)} in ${lead.locality}${input.scheduledAt ? ` · ${formatIST(input.scheduledAt)}` : ' · date TBC'}.`,
          dedupeKey: `sv_assign:${siteVisit.id}:${input.assigneeId}`,
        });
      }
    });

    return { siteVisit, conflictWarning, churnFlagged };
  },

  async reassignSiteVisit(
    visitId: string,
    newAssigneeId: string,
    reason: string,
    actor: User,
    expectedVersion: number
  ): Promise<{ siteVisit: SiteVisit; conflictWarning?: string }> {
    let updated!: SiteVisit;
    let conflictWarning: string | undefined;
    mutateDb((d) => {
      const sv = d.siteVisits.find((x) => x.id === visitId);
      if (!sv) throw new ServiceError('NOT_FOUND', 'Site visit not found.');
      if (sv.version !== expectedVersion) {
        const lastEv = [...d.timeline].reverse().find((e) => e.leadId === sv.leadId && e.category === 'Visits');
        throw new ServiceError(
          'VERSION_CONFLICT',
          `Already changed by ${lastEv?.actorName || 'another teammate'}. Reload to see the current assignee.`
        );
      }
      const fromUser = d.users.find((u) => u.id === sv.assigneeId);
      const toUser = d.users.find((u) => u.id === newAssigneeId);
      const conflict = findSiteVisitConflict(newAssigneeId, sv.scheduledAt, d.siteVisits, sv.id);
      if (conflict) {
        conflictWarning = `${toUser?.fullName || 'Assignee'} has another visit within 2 hours.`;
      }
      const isTakeBack = newAssigneeId === actor.id;
      sv.assigneeId = newAssigneeId;
      sv.version += 1;
      sv.updatedAt = new Date().toISOString();
      sv.reason = reason.trim() || undefined;
      appendEvent(
        d,
        sv.leadId,
        actor,
        'Visits',
        isTakeBack ? 'site_visit_taken_back' : 'site_visit_reassigned',
        isTakeBack
          ? `Site visit taken back by ${actor.fullName} (from ${fromUser?.fullName || 'Pool'})`
          : `Site visit reassigned: ${fromUser?.fullName || 'Pool'} → ${toUser?.fullName || 'staff'}`,
        reason.trim() || conflictWarning || undefined
      );
      if (newAssigneeId !== actor.id) {
        const lead = d.leads.find((l) => l.id === sv.leadId);
        notificationsService.pushSync({
          userId: newAssigneeId,
          leadId: sv.leadId,
          type: 'site_visit',
          priority: 'high',
          title: 'Site visit reassigned to you',
          body: `${lead ? getFirstName(lead.customerName) : 'Customer'} reassigned by ${getFirstName(actor.fullName)}.`,
          dedupeKey: `sv_re:${sv.id}:${sv.version}:${newAssigneeId}`,
        });
      }
      updated = { ...sv };
    });
    return { siteVisit: updated, conflictWarning };
  },

  async completeSiteVisit(
    visitId: string,
    outcome: {
      status: 'done' | 'rescheduled' | 'cancelled';
      notes: string;
      newScheduledAt?: string;
      nextStep?: 'quote' | 'followup' | 'lost';
      nextFollowUpAt?: string;
      lostReason?: LostReason;
      lostNote?: string;
    },
    actor: User
  ): Promise<SiteVisit> {
    if ((outcome.status === 'rescheduled' || outcome.status === 'cancelled') && outcome.notes.trim().length < 5) {
      throw new ServiceError('VALIDATION_ERROR', 'A reason is required to reschedule or cancel a site visit.');
    }
    if (outcome.status === 'done') {
      if (!outcome.nextStep) {
        throw new ServiceError('VALIDATION_ERROR', 'After visit done, a next step (quote, follow-up, or Lost) is mandatory.');
      }
      if ((outcome.nextStep === 'quote' || outcome.nextStep === 'followup') && !outcome.nextFollowUpAt) {
        throw new ServiceError('VALIDATION_ERROR', 'Pick a due date for the next step.');
      }
      if (outcome.nextStep === 'lost') {
        const check = validateLostReason(outcome.lostReason, outcome.lostNote);
        if (!check.valid) throw new ServiceError('VALIDATION_ERROR', check.error || 'Lost reason required.');
      }
    }

    let updated!: SiteVisit;
    mutateDb((d) => {
      const sv = d.siteVisits.find((x) => x.id === visitId);
      if (!sv) throw new ServiceError('NOT_FOUND', 'Site visit not found.');
      const lead = d.leads.find((l) => l.id === sv.leadId)!;
      const nowIso = new Date().toISOString();
      sv.status = outcome.status === 'rescheduled' ? 'scheduled' : outcome.status;
      if (outcome.status === 'rescheduled' && outcome.newScheduledAt) {
        sv.scheduledAt = outcome.newScheduledAt;
      }
      sv.notes = outcome.notes.trim();
      sv.version += 1;
      sv.updatedAt = nowIso;

      if (outcome.status === 'done') {
        if (!lead.milestones.includes('Site visit done')) lead.milestones.push('Site visit done');
        if (outcome.nextStep === 'lost') {
          lead.stage = 'Lost';
          lead.lostReason = outcome.lostReason;
          lead.lostNote = outcome.lostNote;
          d.followUps.forEach((f) => {
            if (f.leadId === lead.id && f.status === 'open') f.status = 'cancelled';
          });
        } else {
          d.followUps.push({
            id: makeId('fu'),
            leadId: lead.id,
            ownerId: lead.ownerId || actor.id,
            dueAt: outcome.nextFollowUpAt!,
            reason: outcome.nextStep === 'quote' ? 'Prepare site-based final quote' : 'Follow up after site visit',
            status: 'open',
            createdAt: nowIso,
          });
        }
      }

      appendEvent(
        d,
        sv.leadId,
        actor,
        'Visits',
        'visit_outcome',
        `Site visit ${outcome.status}`,
        outcome.notes.trim()
      );
      updated = { ...sv };
    });
    return updated;
  },

  async addNote(leadId: string, text: string, actor: User): Promise<TimelineEvent> {
    if (!canEditLeadsAndLogCalls(actor.role) && actor.role !== Role.Designer && actor.role !== Role.Accounts) {
      throw new ServiceError('PERMISSION_DENIED', `${actor.role} cannot add notes.`);
    }
    if (!text.trim()) throw new ServiceError('VALIDATION_ERROR', 'Note cannot be empty.');
    let ev!: TimelineEvent;
    mutateDb((d) => {
      const lead = d.leads.find((l) => l.id === leadId);
      if (!lead) throw new ServiceError('NOT_FOUND', 'Lead not found.');
      lead.lastNote = text.trim();
      lead.lastNoteAt = new Date().toISOString();
      lead.updatedAt = lead.lastNoteAt;
      ev = appendEvent(d, leadId, actor, 'Notes', 'note_added', 'Added note', text.trim());
    });
    return ev;
  },

  async bulkAssignLeads(leadIds: string[], newOwnerId: string | null, actor: User): Promise<number> {
    let count = 0;
    for (const id of leadIds) {
      await this.reassignLeadOwner(id, newOwnerId, 'Bulk assignment', actor);
      count++;
    }
    return count;
  },

  async bulkArchiveLeads(leadIds: string[], reason: string, actor: User): Promise<number> {
    let count = 0;
    for (const id of leadIds) {
      await this.changeLeadStage(id, 'Archived', actor, { archivedReason: reason });
      count++;
    }
    return count;
  },
};
