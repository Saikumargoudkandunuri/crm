import { Quotation, QuotationStatus, QuotationType, Role, User } from '../types/domain';
import { formatINRFromPaise, getFirstName, makeId } from '../utils/format';
import { canEditLeadsAndLogCalls, isTenXAmountAnomaly } from '../utils/rules';
import { notificationsService } from './notificationsService';
import { loadDb, mutateDb, ServiceError, simLatency } from './storage';

/**
 * BACKEND CONTRACT: quotationsService
 * - Version numbers (`v1`, `v2`, `v3`) are assigned STRICTLY by the service
 *   layer inside a serial mutex so simultaneous uploads never overwrite each other.
 * - PDFs are stored unmodified; server-side PDF optimization will be added with the backend.
 */

export interface UploadQuotationInput {
  leadId: string;
  quotationNumber: string;
  amountPaise: number;
  type: QuotationType;
  status?: QuotationStatus;
  revisionNote?: string;
  fileName?: string;
  fileId?: string;
  followUpInDays?: number;
  requestedVersionHint?: number; // triggers duplicate-version warning if colliding
}

// Serial promise queue simulating a server DB transaction lock for version numbering
let versionLock: Promise<unknown> = Promise.resolve();

export const quotationsService = {
  async listQuotations(leadId?: string): Promise<Quotation[]> {
    await simLatency(15);
    const db = loadDb();
    return db.quotations
      .filter((q) => !leadId || q.leadId === leadId)
      .sort((a, b) => {
        if (a.quotationNumber !== b.quotationNumber) {
          return a.quotationNumber.localeCompare(b.quotationNumber);
        }
        return a.version - b.version;
      });
  },

  async uploadQuotation(
    input: UploadQuotationInput,
    actor: User
  ): Promise<{ quotation: Quotation; warnings: string[] }> {
    if (!canEditLeadsAndLogCalls(actor.role)) {
      throw new ServiceError('PERMISSION_DENIED', `${actor.role} cannot upload quotations.`);
    }
    const qNum = input.quotationNumber.trim().toUpperCase();
    if (!qNum) throw new ServiceError('VALIDATION_ERROR', 'Quotation number is required.');
    if (!Number.isFinite(input.amountPaise) || input.amountPaise <= 0) {
      throw new ServiceError('VALIDATION_ERROR', 'Enter a valid amount in INR.');
    }

    const execute = async () => {
      await simLatency(25);
      const warnings: string[] = [];
      let created!: Quotation;
      const now = new Date();
      const nowIso = now.toISOString();

      mutateDb((d) => {
        const lead = d.leads.find((l) => l.id === input.leadId);
        if (!lead) throw new ServiceError('NOT_FOUND', 'Lead not found.');

        // Warn if same quotation number exists on another customer
        const otherCustomer = d.quotations.find(
          (q) => q.quotationNumber === qNum && q.customerId !== lead.customerId
        );
        if (otherCustomer) {
          warnings.push(
            `Warning: Quotation number ${qNum} already exists on another customer record.`
          );
        }

        const existing = d.quotations
          .filter((q) => q.quotationNumber === qNum && q.leadId === lead.id)
          .sort((a, b) => a.version - b.version);

        const prev = existing[existing.length - 1];
        const nextVersion = prev ? prev.version + 1 : 1;

        if (input.requestedVersionHint && existing.some((e) => e.version === input.requestedVersionHint)) {
          warnings.push(
            `Concurrent/duplicate version v${input.requestedVersionHint} detected — automatically assigned v${nextVersion}.`
          );
        }

        if (prev && !input.revisionNote?.trim()) {
          throw new ServiceError(
            'VALIDATION_ERROR',
            'A revision note explaining what the customer changed is required for new versions.'
          );
        }

        if (prev && isTenXAmountAnomaly(prev.amountPaise, input.amountPaise)) {
          warnings.push(
            `Amount anomaly warning: ${formatINRFromPaise(input.amountPaise)} differs by 10x+ from v${prev.version} (${formatINRFromPaise(prev.amountPaise)}). Check units (Rs vs lakhs).`
          );
        }

        const id = makeId('q');
        // Mark previous versions not current (never overwrite or delete!)
        existing.forEach((e) => {
          if (e.isCurrent) {
            e.isCurrent = false;
            e.supersededById = id;
          }
          if (e.status === 'Sent' || e.status === 'Draft') {
            e.status = 'Revised';
          }
          if (e.status === 'Accepted') {
            warnings.push(
              `Note: Quotation ${qNum} v${e.version} was already Accepted. Revision has been logged for CEO review.`
            );
          }
        });

        // A site-based quote supersedes older plan-based estimates cleanly while keeping them visible
        if (input.type === 'Site-based quote') {
          d.quotations.forEach((e) => {
            if (e.leadId === lead.id && e.type === 'Plan-based estimate' && e.isCurrent) {
              e.isCurrent = false;
              e.supersededById = id;
            }
          });
        }

        created = {
          id,
          leadId: lead.id,
          customerId: lead.customerId,
          quotationNumber: qNum,
          version: nextVersion,
          amountPaise: Math.round(input.amountPaise),
          type: input.type,
          status: input.status || 'Sent',
          revisionNote: input.revisionNote?.trim() || undefined,
          fileName: input.fileName || `${qNum}_v${nextVersion}.pdf`,
          fileId: input.fileId,
          uploadedById: actor.id,
          uploadedAt: nowIso,
          isCurrent: true,
        };
        d.quotations.push(created);

        // Update milestones
        if (input.type === 'Plan-based estimate' && !lead.milestones.includes('Plan-based quote sent')) {
          lead.milestones.push('Plan-based quote sent');
        }
        if (input.type === 'Site-based quote' && !lead.milestones.includes('Final quote sent')) {
          lead.milestones.push('Final quote sent');
        }
        if (lead.stage === 'New' || lead.stage === 'Contacted') {
          lead.stage = 'Quote or Visit in progress';
        }
        lead.version += 1;
        lead.updatedAt = nowIso;

        // Auto-create follow-up due in N days (default 2)
        const followDays = input.followUpInDays ?? d.settings.quoteFollowUpDefaultDays;
        const dueDate = new Date(now.getTime() + followDays * 86400000).toISOString();
        d.followUps.push({
          id: makeId('fu'),
          leadId: lead.id,
          ownerId: lead.ownerId || actor.id,
          dueAt: dueDate,
          reason: `Follow up on quotation ${qNum} v${nextVersion}`,
          status: 'open',
          createdAt: nowIso,
        });

        d.timeline.push({
          id: makeId('ev'),
          leadId: lead.id,
          actorId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          category: 'Quotes',
          type: prev ? 'quotation_revised' : 'quotation_uploaded',
          summary: `Quotation ${qNum} v${nextVersion} (${input.type}) — ${formatINRFromPaise(input.amountPaise)}`,
          detail: [input.revisionNote?.trim(), ...warnings].filter(Boolean).join(' · ') || undefined,
          source: typeof window !== 'undefined' && window.innerWidth < 768 ? 'mobile' : 'web',
          createdAt: nowIso,
        });

        // Notify lead owner / managers
        if (lead.ownerId && lead.ownerId !== actor.id) {
          notificationsService.pushSync({
            userId: lead.ownerId,
            leadId: lead.id,
            type: 'quotation_uploaded',
            priority: 'normal',
            title: `Quotation ${qNum} v${nextVersion}`,
            body: `Uploaded for ${getFirstName(lead.customerName)}.`,
            dedupeKey: `q_up:${id}:${lead.ownerId}`,
          });
        }
      });

      return { quotation: created, warnings };
    };

    const next = versionLock.then(execute, execute);
    versionLock = next.catch(() => {});
    return next;
  },

  async updateQuotationStatus(
    id: string,
    status: QuotationStatus,
    actor: User,
    reason?: string
  ): Promise<Quotation> {
    if (!canEditLeadsAndLogCalls(actor.role)) {
      throw new ServiceError('PERMISSION_DENIED', `${actor.role} cannot update quotation status.`);
    }
    if (status === 'Archived' && (!reason || reason.trim().length < 5)) {
      throw new ServiceError('VALIDATION_ERROR', 'Archiving a quotation requires a reason.');
    }
    let updated!: Quotation;
    mutateDb((d) => {
      const q = d.quotations.find((x) => x.id === id);
      if (!q) throw new ServiceError('NOT_FOUND', 'Quotation not found.');
      const prevStatus = q.status;
      q.status = status;
      if (status === 'Archived') {
        q.archiveReason = reason?.trim();
        q.isCurrent = false;
      }
      const lead = d.leads.find((l) => l.id === q.leadId);
      if (lead && status === 'Accepted') {
        lead.acceptedQuotationId = q.id;
        // Notify managers
        d.users
          .filter((u) => u.status === 'active' && (u.role === Role.Manager || u.role === Role.CEO))
          .forEach((m) => {
            notificationsService.pushSync({
              userId: m.id,
              leadId: lead.id,
              type: 'quotation_accepted',
              priority: 'high',
              title: `${q.quotationNumber} v${q.version} accepted`,
              body: `${getFirstName(lead.customerName)} accepted the quotation.`,
              dedupeKey: `q_acc:${q.id}:${m.id}`,
            });
          });
      }
      d.timeline.push({
        id: makeId('ev'),
        leadId: q.leadId,
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        category: 'Quotes',
        type: 'quotation_status',
        summary: `${q.quotationNumber} v${q.version} status: ${prevStatus} → ${status}`,
        detail: reason?.trim() || undefined,
        source: 'web',
        createdAt: new Date().toISOString(),
      });
      updated = { ...q };
    });
    return updated;
  },
};
