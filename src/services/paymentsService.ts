import { PaymentEntry, PaymentMode, Project, Role, User } from '../types/domain';
import { formatINRFromPaise, getFirstName, makeId } from '../utils/format';
import {
  calculateProjectPaymentSummary,
  canEnterProjectStage,
  canOverridePaymentGate,
  canRecordPayments,
} from '../utils/rules';
import { notificationsService } from './notificationsService';
import { loadDb, mutateDb, ServiceError, simLatency } from './storage';

/**
 * BACKEND CONTRACT: paymentsService
 * - Money is stored as integer paise (`100 paise = Rs 1`).
 * - Idempotent project creation: UNIQUE(lead_id) guarantees exactly 1 project even on double Won tap.
 * - Corrections are negative reversal entries with a reason; payments are never edited or deleted.
 * - In production, redact `contractValuePaise` and payment amounts in API DTOs for `Salesperson` role.
 */

export interface RecordPaymentInput {
  projectId: string;
  amountPaise: number;
  date: string;
  mode: PaymentMode;
  reference: string;
  receiptFileId?: string;
}

export const paymentsService = {
  async listProjects(): Promise<Project[]> {
    await simLatency(15);
    return [...loadDb().projects].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  },

  async getProjectById(projectId: string): Promise<Project | null> {
    await simLatency(10);
    return loadDb().projects.find((p) => p.id === projectId) || null;
  },

  async listPayments(projectId?: string): Promise<PaymentEntry[]> {
    await simLatency(10);
    const db = loadDb();
    return db.payments
      .filter((p) => !projectId || p.projectId === projectId)
      .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime());
  },

  async createProjectFromWonLead(
    leadId: string,
    quotationId: string,
    actor: User
  ): Promise<{ project: Project; alreadyExisted: boolean }> {
    await simLatency(20);
    const db = loadDb();
    const existing = db.projects.find((p) => p.leadId === leadId);
    if (existing) {
      return { project: existing, alreadyExisted: true };
    }
    const lead = db.leads.find((l) => l.id === leadId);
    if (!lead) throw new ServiceError('NOT_FOUND', 'Lead not found.');
    const q = db.quotations.find((x) => x.id === quotationId);
    if (!q) throw new ServiceError('VALIDATION_ERROR', 'An accepted quotation version is required to mark a lead Won.');

    let created!: Project;
    mutateDb((d) => {
      // Double-check inside mutation for atomic idempotency
      const dup = d.projects.find((p) => p.leadId === leadId);
      if (dup) {
        created = dup;
        return;
      }
      const nextNum = 201 + d.projects.length;
      const nowIso = new Date().toISOString();
      created = {
        id: makeId('p'),
        code: `PRJ-${nextNum}`,
        leadId: lead.id,
        customerId: lead.customerId,
        customerName: lead.customerName,
        title: `${lead.customerName} · ${lead.propertyType}`,
        locality: lead.locality,
        acceptedQuotationId: q.id,
        acceptedQuotationLabel: `${q.quotationNumber} v${q.version}`,
        contractValuePaise: q.amountPaise,
        stage: 'Won',
        salesOwnerId: lead.ownerId || actor.id,
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      d.projects.unshift(created);
      const mutLead = d.leads.find((l) => l.id === leadId)!;
      mutLead.stage = 'Won';
      mutLead.acceptedQuotationId = q.id;
      mutLead.version += 1;
      mutLead.updatedAt = nowIso;
      const mutQ = d.quotations.find((x) => x.id === q.id)!;
      mutQ.status = 'Accepted';
      d.followUps.forEach((f) => {
        if (f.leadId === leadId && f.status === 'open') {
          f.status = 'completed';
          f.completedAt = nowIso;
        }
      });
      d.timeline.push({
        id: makeId('ev'),
        leadId,
        projectId: created.id,
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        category: 'System',
        type: 'project_created',
        summary: `Project ${created.code} created from Won deal`,
        detail: `Contract value set from ${q.quotationNumber} v${q.version} (${formatINRFromPaise(q.amountPaise)})`,
        source: 'web',
        createdAt: nowIso,
      });
    });

    return { project: created, alreadyExisted: false };
  },

  async recordPayment(input: RecordPaymentInput, actor: User): Promise<PaymentEntry> {
    if (!canRecordPayments(actor.role)) {
      throw new ServiceError(
        'PERMISSION_DENIED',
        `${actor.role} cannot record payments. Contact Accounts, Manager, CEO, or Administrator.`
      );
    }
    if (!Number.isFinite(input.amountPaise) || input.amountPaise <= 0) {
      throw new ServiceError('VALIDATION_ERROR', 'Payment amount must be greater than zero.');
    }
    if (!input.reference.trim()) {
      throw new ServiceError('VALIDATION_ERROR', 'Payment reference (UTR / cheque / txn ID) is required.');
    }

    let entry!: PaymentEntry;
    mutateDb((d) => {
      const proj = d.projects.find((p) => p.id === input.projectId);
      if (!proj) throw new ServiceError('NOT_FOUND', 'Project not found.');
      const before = calculateProjectPaymentSummary(proj, d.payments, d.settings.advanceGatePercent);

      entry = {
        id: makeId('pay'),
        projectId: proj.id,
        amountPaise: Math.round(input.amountPaise),
        date: input.date,
        mode: input.mode,
        reference: input.reference.trim(),
        receiptFileId: input.receiptFileId,
        recordedById: actor.id,
        recordedAt: new Date().toISOString(),
      };
      d.payments.unshift(entry);
      proj.version += 1;
      proj.updatedAt = entry.recordedAt;

      const after = calculateProjectPaymentSummary(proj, d.payments, d.settings.advanceGatePercent);
      d.timeline.push({
        id: makeId('ev'),
        leadId: proj.leadId,
        projectId: proj.id,
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        category: 'Payments',
        type: 'payment_recorded',
        summary: `Payment recorded: ${formatINRFromPaise(entry.amountPaise)} (${entry.mode})`,
        detail: `Ref: ${entry.reference} · Received now ${after.percentReceived.toFixed(1)}%`,
        source: 'web',
        createdAt: entry.recordedAt,
      });

      if (!before.gateMet && after.gateMet) {
        const recipients = new Set<string>([proj.salesOwnerId]);
        if (proj.designerId) recipients.add(proj.designerId);
        d.users
          .filter((u) => u.status === 'active' && (u.role === Role.Accounts || u.role === Role.Manager))
          .forEach((u) => recipients.add(u.id));
        recipients.forEach((uid) => {
          notificationsService.pushSync({
            userId: uid,
            leadId: proj.leadId,
            projectId: proj.id,
            type: 'payment_gate_reached',
            priority: 'high',
            title: `${d.settings.advanceGatePercent}% advance gate reached`,
            body: `${getFirstName(proj.customerName)} (${proj.code}) can now enter Design in progress.`,
            dedupeKey: `gate_met:${proj.id}:${uid}`,
          });
        });
      }
    });

    return entry;
  },

  async reversePayment(paymentId: string, reason: string, actor: User): Promise<PaymentEntry> {
    if (!canRecordPayments(actor.role)) {
      throw new ServiceError('PERMISSION_DENIED', `${actor.role} cannot reverse payments.`);
    }
    if (!reason || reason.trim().length < 8) {
      throw new ServiceError('VALIDATION_ERROR', 'A reversal reason (at least 8 characters) is required.');
    }
    let reversal!: PaymentEntry;
    mutateDb((d) => {
      const orig = d.payments.find((p) => p.id === paymentId);
      if (!orig) throw new ServiceError('NOT_FOUND', 'Payment entry not found.');
      if (orig.isReversal) throw new ServiceError('VALIDATION_ERROR', 'Cannot reverse a reversal entry.');
      if (d.payments.some((p) => p.reversesPaymentId === paymentId)) {
        throw new ServiceError('VALIDATION_ERROR', 'This payment has already been reversed.');
      }
      const proj = d.projects.find((p) => p.id === orig.projectId)!;
      reversal = {
        id: makeId('rev'),
        projectId: orig.projectId,
        amountPaise: -Math.abs(orig.amountPaise),
        date: new Date().toISOString(),
        mode: orig.mode,
        reference: `REV-${orig.reference}`,
        recordedById: actor.id,
        recordedAt: new Date().toISOString(),
        isReversal: true,
        reversesPaymentId: orig.id,
        reason: reason.trim(),
      };
      d.payments.unshift(reversal);
      d.timeline.push({
        id: makeId('ev'),
        leadId: proj.leadId,
        projectId: proj.id,
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        category: 'Payments',
        type: 'payment_reversed',
        summary: `Payment reversed: ${formatINRFromPaise(reversal.amountPaise)}`,
        detail: `Reason: ${reason.trim()} (refers to ${orig.reference})`,
        source: 'web',
        createdAt: reversal.recordedAt,
      });
    });
    return reversal;
  },

  async reviseContractValue(projectId: string, newValuePaise: number, reason: string, actor: User): Promise<Project> {
    if (!canRecordPayments(actor.role)) {
      throw new ServiceError('PERMISSION_DENIED', `${actor.role} cannot revise contract value.`);
    }
    if (newValuePaise <= 0) throw new ServiceError('VALIDATION_ERROR', 'Contract value must be positive.');
    if (!reason.trim()) throw new ServiceError('VALIDATION_ERROR', 'A revision reason is required.');
    let updated!: Project;
    mutateDb((d) => {
      const proj = d.projects.find((p) => p.id === projectId);
      if (!proj) throw new ServiceError('NOT_FOUND', 'Project not found.');
      const oldVal = proj.contractValuePaise;
      proj.contractValuePaise = Math.round(newValuePaise);
      proj.version += 1;
      proj.updatedAt = new Date().toISOString();
      const summary = calculateProjectPaymentSummary(proj, d.payments, d.settings.advanceGatePercent);
      d.timeline.push({
        id: makeId('ev'),
        leadId: proj.leadId,
        projectId: proj.id,
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        category: 'Payments',
        type: 'contract_revised',
        summary: `Contract value revised: ${formatINRFromPaise(oldVal)} → ${formatINRFromPaise(newValuePaise)}`,
        detail: `${reason.trim()} · Received % recalculated to ${summary.percentReceived.toFixed(1)}%`,
        source: 'web',
        createdAt: proj.updatedAt,
      });
      updated = { ...proj };
    });
    return updated;
  },

  async advanceProjectStage(projectId: string, targetStage: string, actor: User): Promise<Project> {
    let updated!: Project;
    mutateDb((d) => {
      const proj = d.projects.find((p) => p.id === projectId);
      if (!proj) throw new ServiceError('NOT_FOUND', 'Project not found.');
      const gateCheck = canEnterProjectStage(
        proj,
        targetStage,
        d.payments,
        d.settings.advanceGatePercent,
        d.settings.projectStages
      );
      if (!gateCheck.allowed) {
        // Notify owner & Accounts
        const shortfallText = gateCheck.shortfallPaise
          ? `${formatINRFromPaise(gateCheck.shortfallPaise)} more needed`
          : 'advance below gate';
        d.users
          .filter((u) => u.id === proj.salesOwnerId || u.role === Role.Accounts)
          .forEach((u) => {
            notificationsService.pushSync({
              userId: u.id,
              leadId: proj.leadId,
              projectId: proj.id,
              type: 'manager_alert',
              priority: 'high',
              title: `Advance gate blocked ${proj.code}`,
              body: `Waiting for advance: ${shortfallText}.`,
              dedupeKey: `gate_block:${proj.id}:${targetStage}:${u.id}`,
            });
          });
        throw new ServiceError('GATE_BLOCKED', gateCheck.reason || 'Advance gate not met.', {
          shortfallPaise: gateCheck.shortfallPaise,
        });
      }
      const oldStage = proj.stage;
      proj.stage = targetStage;
      proj.version += 1;
      proj.updatedAt = new Date().toISOString();
      d.timeline.push({
        id: makeId('ev'),
        leadId: proj.leadId,
        projectId: proj.id,
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        category: 'System',
        type: 'project_stage_changed',
        summary: `Project stage: ${oldStage} → ${targetStage}`,
        source: 'web',
        createdAt: proj.updatedAt,
      });
      updated = { ...proj };
    });
    return updated;
  },

  async overridePaymentGate(projectId: string, reason: string, actor: User): Promise<Project> {
    if (!canOverridePaymentGate(actor.role)) {
      throw new ServiceError(
        'PERMISSION_DENIED',
        'Only CEO and Administrator can override the advance payment gate.'
      );
    }
    if (!reason || reason.trim().length < 10) {
      throw new ServiceError(
        'VALIDATION_ERROR',
        'A mandatory override reason (at least 10 characters) is required.'
      );
    }
    let updated!: Project;
    mutateDb((d) => {
      const proj = d.projects.find((p) => p.id === projectId);
      if (!proj) throw new ServiceError('NOT_FOUND', 'Project not found.');
      const summary = calculateProjectPaymentSummary(proj, d.payments, d.settings.advanceGatePercent);
      const nowIso = new Date().toISOString();
      proj.gateOverride = {
        id: makeId('ovr'),
        projectId: proj.id,
        actorId: actor.id,
        actorRole: actor.role,
        reason: reason.trim(),
        receivedPercentAtOverride: summary.percentReceived,
        gatePercentAtOverride: d.settings.advanceGatePercent,
        createdAt: nowIso,
      };
      proj.version += 1;
      proj.updatedAt = nowIso;
      d.timeline.push({
        id: makeId('ev'),
        leadId: proj.leadId,
        projectId: proj.id,
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        category: 'Payments',
        type: 'gate_override',
        summary: `Payment gate overridden by ${actor.role} (at ${summary.percentReceived.toFixed(1)}%)`,
        detail: `Reason: ${reason.trim()}`,
        source: 'web',
        createdAt: nowIso,
      });
      updated = { ...proj };
    });
    return updated;
  },
};
