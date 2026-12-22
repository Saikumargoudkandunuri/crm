import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Camera,
  CheckCircle2,
  Map,
  MapPin,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOutgoing,
  RotateCcw,
  UserPlus,
} from 'lucide-react';
import { FileRecord, LeadStage, LostReason } from '../../types/domain';
import { useCRMStore } from '../../store/useCRMStore';
import { leadsService } from '../../services/leadsService';
import { paymentsService } from '../../services/paymentsService';
import { formatINRFromPaise, formatIST, getQuickPickFollowUpDates } from '../../utils/format';
import {
  canEditLeadsAndLogCalls,
  CLOSED_STAGES,
  leadNeedsNextStep,
  LOST_REASONS,
  OPEN_STAGES,
} from '../../utils/rules';
import { Avatar } from '../ui/Avatar';
import { Modal } from '../ui/Modal';
import { SiteVisitModal } from '../modals/SiteVisitModal';
import { FileViewerModal } from '../modals/FileViewerModal';
import { TimelineTab } from './TimelineTab';
import { QuotationsTab } from './QuotationsTab';
import { FilesTab } from './FilesTab';

interface LeadDetailPanelProps {
  leadId: string;
  showBackButton?: boolean;
}

export const LeadDetailPanel: React.FC<LeadDetailPanelProps> = ({
  leadId,
  showBackButton = false,
}) => {
  const { db, currentUser, openOutcomeModal, pushToast } = useCRMStore();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'timeline' | 'quotations' | 'files' | 'details'>('timeline');
  const [siteVisitOpen, setSiteVisitOpen] = useState(false);
  const [viewer, setViewer] = useState<{ files: FileRecord[]; index: number } | null>(null);
  const [lostModalOpen, setLostModalOpen] = useState(false);
  const [lostReason, setLostReason] = useState<LostReason>('Price');
  const [lostNote, setLostNote] = useState('');
  const [reopenModalOpen, setReopenModalOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [reassignOpen, setReassignOpen] = useState(false);
  const [newOwnerId, setNewOwnerId] = useState('');
  const [reassignReason, setReassignReason] = useState('');
  const [wonModalOpen, setWonModalOpen] = useState(false);
  const [acceptedQId, setAcceptedQId] = useState('');
  const [scheduleNextOpen, setScheduleNextOpen] = useState(false);
  const [nextFollowUpAt, setNextFollowUpAt] = useState(getQuickPickFollowUpDates()[0].iso);
  const [nextFollowUpReason, setNextFollowUpReason] = useState('');

  const lead = db.leads.find((l) => l.id === leadId);
  const owner = db.users.find((u) => u.id === lead?.ownerId);
  const openFollowUps = useMemo(
    () => db.followUps.filter((f) => f.leadId === leadId && f.status === 'open'),
    [db.followUps, leadId]
  );
  const pendingCall = useMemo(
    () => db.pendingCalls.find((c) => c.leadId === leadId && !c.resolved),
    [db.pendingCalls, leadId]
  );
  const leadVisits = useMemo(
    () => db.siteVisits.filter((v) => v.leadId === leadId),
    [db.siteVisits, leadId]
  );
  const leadQuotes = useMemo(
    () => db.quotations.filter((q) => q.leadId === leadId),
    [db.quotations, leadId]
  );
  const leadFiles = useMemo(
    () => db.files.filter((f) => f.leadId === leadId),
    [db.files, leadId]
  );
  const linkedProject = useMemo(
    () => db.projects.find((p) => p.leadId === leadId),
    [db.projects, leadId]
  );

  if (!lead) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-sm text-[var(--text-muted)]">
        Select a lead to view timeline, quotations, and site files.
      </div>
    );
  }

  const needsNext = leadNeedsNextStep(lead, db.followUps);
  const canEdit = currentUser ? canEditLeadsAndLogCalls(currentUser.role) : false;
  const planCount = leadFiles.filter((f) => f.type === 'House plan / floor plan').length;
  const photoCount = leadFiles.filter((f) => f.type === 'Site visit photo').length;
  const activeUsers = db.users.filter((u) => u.status === 'active');

  const handleCall = async (source: 'crm_tap' | 'outside_crm' | 'inbound') => {
    if (!currentUser) return;
    try {
      const res = await leadsService.startCall(lead.id, currentUser, source);
      if (res.concurrentCallerWarning) pushToast(res.concurrentCallerWarning, 'warning');
      if (source === 'crm_tap' && typeof window !== 'undefined') {
        const tel = lead.phone.replace(/\s+/g, '');
        const a = document.createElement('a');
        a.href = `tel:${tel}`;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      openOutcomeModal(lead.id);
    } catch (err: any) {
      pushToast(err.message, 'error');
      if (err.code === 'CALL_OUTCOME_PENDING' && err.meta?.pendingLeadId) {
        openOutcomeModal(err.meta.pendingLeadId);
      }
    }
  };

  const handleStageChange = async (newStage: LeadStage) => {
    if (!currentUser) return;
    if (newStage === 'Lost') {
      setLostModalOpen(true);
      return;
    }
    if (newStage === 'Won') {
      setAcceptedQId(lead.acceptedQuotationId || leadQuotes[leadQuotes.length - 1]?.id || '');
      setWonModalOpen(true);
      return;
    }
    try {
      await leadsService.changeLeadStage(lead.id, newStage, currentUser, { expectedVersion: lead.version });
      pushToast(`Stage moved to ${newStage}.`, 'success');
    } catch (err: any) {
      pushToast(err.message, 'error');
      if (err.message.includes('Rule 1')) setScheduleNextOpen(true);
    }
  };

  const handleClaim = async () => {
    if (!currentUser) return;
    try {
      await leadsService.claimLead(lead.id, currentUser, lead.version);
      pushToast(`You claimed ${lead.customerName}.`, 'success');
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  return (
    <div className="flex h-full flex-col bg-[var(--bg-surface)]">
      {/* Header */}
      <div className="border-b border-[var(--border-subtle)] px-4 py-3.5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            {showBackButton && (
              <button
                type="button"
                onClick={() => navigate('/leads')}
                aria-label="Back to leads"
                className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] md:hidden"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <h1 className="truncate text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                  {lead.customerName}
                </h1>
                <span className="font-mono-num text-xs text-[var(--text-muted)]">{lead.code}</span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[var(--text-secondary)]">
                <span className="font-mono-num">{lead.phone}</span>
                <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                <span>{lead.locality}</span>
                <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                <span>{lead.propertyType}</span>
                <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                <span className="font-mono-num">{formatINRFromPaise(lead.estimatedBudgetPaise)}</span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-muted)]">{lead.requirement}</p>
            </div>
          </div>

          <div className="hidden sm:flex shrink-0 items-center gap-1.5">
            {lead.stage === 'New' && !lead.ownerId && canEdit && (
              <button
                type="button"
                onClick={handleClaim}
                className="rounded-lg border border-[var(--brand)] bg-[var(--brand-soft)] px-3 py-2 text-xs font-semibold text-[var(--brand-text)] hover:opacity-90"
              >
                Claim lead
              </button>
            )}
            <button
              type="button"
              onClick={() => handleCall('crm_tap')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--brand)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--brand-hover)]"
            >
              <Phone className="h-3.5 w-3.5" />
              Call
            </button>
            <button
              type="button"
              onClick={() => setSiteVisitOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <MapPin className="h-3.5 w-3.5" />
              Site visit
            </button>
          </div>
        </div>

        {/* Rule Banners */}
        {pendingCall && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-900 dark:bg-red-950/60 dark:text-red-100">
            <div className="flex items-center gap-2">
              <PhoneCall className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <span>
                <strong>Call outcome pending</strong> under{' '}
                {db.users.find((u) => u.id === pendingCall.userId)?.fullName || 'staff'} since{' '}
                {formatIST(pendingCall.startedAt)}.
              </span>
            </div>
            {pendingCall.userId === currentUser?.id && (
              <button
                type="button"
                onClick={() => openOutcomeModal(lead.id)}
                className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700"
              >
                Log outcome
              </button>
            )}
          </div>
        )}

        {needsNext && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-900 dark:bg-red-950/60 dark:text-red-100">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <span><strong>Needs next step:</strong> Rule 1 requires an open follow-up date &amp; time on every open lead.</span>
            </div>
            <button
              type="button"
              onClick={() => setScheduleNextOpen(true)}
              className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700"
            >
              Schedule now
            </button>
          </div>
        )}

        {linkedProject && (
          <div className="flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
            <span className="flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="h-4 w-4" /> Converted to Project {linkedProject.code} ({linkedProject.stage})
            </span>
            <button
              type="button"
              onClick={() => navigate(`/projects/${linkedProject.id}`)}
              className="font-semibold underline hover:no-underline"
            >
              Open project
            </button>
          </div>
        )}

        {/* Quick Meta Controls Row */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="Lead stage"
            value={lead.stage}
            onChange={(e) => handleStageChange(e.target.value as LeadStage)}
            disabled={!canEdit}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-medium"
          >
            {[...OPEN_STAGES, ...CLOSED_STAGES].map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              setNewOwnerId(lead.ownerId || currentUser?.id || '');
              setReassignOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs hover:bg-[var(--bg-hover)]"
          >
            {owner ? (
              <Avatar name={owner.fullName} color={owner.avatarColor} size="xs" />
            ) : (
              <UserPlus className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            )}
            <span>{owner ? owner.fullName : 'Shared pool'}</span>
          </button>

          {lead.stage === 'Lost' && (
            <button
              type="button"
              onClick={() => setReopenModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900 dark:bg-amber-950/60 dark:text-amber-200"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reopen
            </button>
          )}

          <button
            type="button"
            onClick={() => handleCall('outside_crm')}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <PhoneOutgoing className="h-3 w-3" /> Called outside CRM
          </button>
          <button
            type="button"
            onClick={() => handleCall('inbound')}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <PhoneIncoming className="h-3 w-3" /> Customer called me
          </button>

          {(planCount > 0 || photoCount > 0) && (
            <div className="ml-auto flex items-center gap-2 text-[11px]">
              {planCount > 0 && (
                <button
                  type="button"
                  onClick={() => setTab('files')}
                  className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400"
                >
                  <Map className="h-3.5 w-3.5" /> {planCount}
                </button>
              )}
              {photoCount > 0 && (
                <button
                  type="button"
                  onClick={() => setTab('files')}
                  className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400"
                >
                  <Camera className="h-3.5 w-3.5" /> {photoCount}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-transparent -mb-3.5 pt-1 overflow-x-auto">
          {[
            { id: 'timeline' as const, label: 'Timeline' },
            { id: 'quotations' as const, label: `Quotes (${leadQuotes.length})` },
            { id: 'files' as const, label: `Files (${leadFiles.length})` },
            { id: 'details' as const, label: 'Details' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`whitespace-nowrap border-b-2 px-3 pb-2.5 text-xs font-medium transition-colors ${
                tab === t.id
                  ? 'border-[var(--brand)] text-[var(--brand-text)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4 pb-24 sm:pb-6">
        {tab === 'timeline' && <TimelineTab leadId={lead.id} />}
        {tab === 'quotations' && (
          <QuotationsTab
            leadId={lead.id}
            onOpenViewer={(files, index) => setViewer({ files, index })}
          />
        )}
        {tab === 'files' && (
          <FilesTab
            leadId={lead.id}
            onOpenViewer={(files, index) => setViewer({ files, index })}
          />
        )}
        {tab === 'details' && (
          <div className="space-y-4 text-xs">
            <div className="grid gap-3 rounded-xl border border-[var(--border-subtle)] p-4 sm:grid-cols-2">
              <div><span className="text-[var(--text-muted)]">Source:</span> <span className="font-medium">{lead.source}</span></div>
              <div><span className="text-[var(--text-muted)]">Locality:</span> <span className="font-medium">{lead.locality}</span></div>
              <div><span className="text-[var(--text-muted)]">Primary phone:</span> <span className="font-mono-num font-medium">{lead.phone}</span></div>
              {lead.altPhone && <div><span className="text-[var(--text-muted)]">Alt phone:</span> <span className="font-mono-num font-medium">{lead.altPhone}</span></div>}
              <div><span className="text-[var(--text-muted)]">Created:</span> <span className="tabular-nums">{formatIST(lead.createdAt)}</span></div>
              <div><span className="text-[var(--text-muted)]">Version:</span> <span className="font-mono-num">v{lead.version}</span></div>
              {lead.lostReason && (
                <div className="sm:col-span-2 text-red-700 dark:text-red-400">
                  Lost reason: <strong>{lead.lostReason}</strong> {lead.lostNote ? `— ${lead.lostNote}` : ''}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] p-4 space-y-2">
              <div className="font-semibold text-[var(--text-primary)]">Open follow-ups ({openFollowUps.length})</div>
              {openFollowUps.length === 0 ? (
                <p className="text-[var(--text-muted)]">None scheduled.</p>
              ) : (
                openFollowUps.map((f) => (
                  <div key={f.id} className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-subtle)] px-3 py-2">
                    <div>
                      <div className="font-medium">{f.reason}</div>
                      <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        Due {formatIST(f.dueAt)} {f.isWaitingForCustomer ? '· Waiting for customer' : ''}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[var(--text-primary)]">Site visits ({leadVisits.length})</span>
                <button
                  type="button"
                  onClick={() => setSiteVisitOpen(true)}
                  className="text-xs font-medium text-[var(--brand-text)] hover:underline"
                >
                  + Assign visit
                </button>
              </div>
              {leadVisits.length === 0 ? (
                <p className="text-[var(--text-muted)]">No site visits scheduled yet.</p>
              ) : (
                leadVisits.map((sv) => {
                  const assignee = db.users.find((u) => u.id === sv.assigneeId);
                  return (
                    <div key={sv.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--bg-subtle)] px-3 py-2">
                      <div>
                        <div className="font-medium">
                          {assignee?.fullName || 'Unassigned'} · {sv.status}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          {sv.scheduledAt ? formatIST(sv.scheduledAt) : 'Date to be fixed'}
                          {sv.notes ? ` · ${sv.notes}` : ''}
                        </div>
                      </div>
                      {currentUser && sv.assigneeId !== currentUser.id && sv.status === 'scheduled' && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await leadsService.reassignSiteVisit(sv.id, currentUser.id, 'Taken back in one tap', currentUser, sv.version);
                              pushToast('Site visit taken back.', 'success');
                            } catch (e: any) {
                              pushToast(e.message, 'error');
                            }
                          }}
                          className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                        >
                          Take back
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Mobile Sticky Call Action Bar */}
      <div className="no-print fixed right-0 bottom-16 left-0 z-30 flex items-center gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-3 py-2 backdrop-blur-md sm:hidden">
        <button
          type="button"
          onClick={() => handleCall('crm_tap')}
          className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--brand)] text-sm font-semibold text-white active:scale-[0.98]"
        >
          <Phone className="h-4 w-4" /> Call {lead.customerName.split(' ')[0]}
        </button>
        <button
          type="button"
          onClick={() => setSiteVisitOpen(true)}
          aria-label="Assign site visit"
          className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--text-primary)]"
        >
          <MapPin className="h-4 w-4" />
        </button>
      </div>

      {/* Modals */}
      <SiteVisitModal open={siteVisitOpen} leadId={lead.id} onClose={() => setSiteVisitOpen(false)} />

      {viewer && (
        <FileViewerModal
          files={viewer.files}
          initialIndex={viewer.index}
          onClose={() => setViewer(null)}
        />
      )}

      <Modal open={lostModalOpen} onClose={() => setLostModalOpen(false)} title="Mark lead as Lost">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!currentUser) return;
            try {
              await leadsService.changeLeadStage(lead.id, 'Lost', currentUser, { lostReason, lostNote });
              pushToast('Lead marked Lost.', 'info');
              setLostModalOpen(false);
            } catch (err: any) {
              pushToast(err.message, 'error');
            }
          }}
          className="space-y-3"
        >
          <select
            value={lostReason}
            onChange={(e) => setLostReason(e.target.value as LostReason)}
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
          >
            {LOST_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <textarea
            rows={3}
            value={lostNote}
            onChange={(e) => setLostNote(e.target.value)}
            placeholder={lostReason === 'Other' ? 'Mandatory note (min 10 characters)' : 'Optional note'}
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setLostModalOpen(false)} className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs">Cancel</button>
            <button type="submit" className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white">Confirm Lost</button>
          </div>
        </form>
      </Modal>

      <Modal open={reopenModalOpen} onClose={() => setReopenModalOpen(false)} title="Reopen Lost lead">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!currentUser) return;
            try {
              await leadsService.reopenLead(lead.id, reopenReason, getQuickPickFollowUpDates()[0].iso, currentUser);
              pushToast('Lead reopened and logged.', 'success');
              setReopenModalOpen(false);
            } catch (err: any) {
              pushToast(err.message, 'error');
            }
          }}
          className="space-y-3"
        >
          <input
            value={reopenReason}
            onChange={(e) => setReopenReason(e.target.value)}
            placeholder="Why is the customer returning?"
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReopenModalOpen(false)} className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs">Cancel</button>
            <button type="submit" className="rounded-lg bg-[var(--brand)] px-4 py-2 text-xs font-semibold text-white">Reopen &amp; schedule</button>
          </div>
        </form>
      </Modal>

      <Modal open={reassignOpen} onClose={() => setReassignOpen(false)} title="Assign or reassign lead owner">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!currentUser) return;
            try {
              const res = await leadsService.reassignLeadOwner(
                lead.id,
                newOwnerId || null,
                reassignReason,
                currentUser,
                lead.version
              );
              if (res.churnFlagged) {
                pushToast('Reassigned! Flagged to Manager (>3 reassignments in 24h).', 'warning');
              } else {
                pushToast('Lead reassigned and logged.', 'success');
              }
              setReassignOpen(false);
            } catch (err: any) {
              pushToast(err.message, 'error');
            }
          }}
          className="space-y-3"
        >
          <select
            value={newOwnerId}
            onChange={(e) => setNewOwnerId(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
          >
            <option value="">Manager Pool (Unassigned)</option>
            {activeUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.id === currentUser?.id ? `Myself (${u.fullName})` : `${u.fullName} (${u.role})`}
              </option>
            ))}
          </select>
          <input
            value={reassignReason}
            onChange={(e) => setReassignReason(e.target.value)}
            placeholder="Reason (optional)"
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReassignOpen(false)} className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs">Cancel</button>
            <button type="submit" className="rounded-lg bg-[var(--brand)] px-4 py-2 text-xs font-semibold text-white">Save assignment</button>
          </div>
        </form>
      </Modal>

      <Modal open={wonModalOpen} onClose={() => setWonModalOpen(false)} title="Mark deal Won & create Project" subtitle="Select the accepted quotation version. Exactly one project is created even if tapped twice.">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!currentUser) return;
            try {
              const res = await paymentsService.createProjectFromWonLead(lead.id, acceptedQId, currentUser);
              pushToast(res.alreadyExisted ? `Project ${res.project.code} already exists.` : `Project ${res.project.code} created!`, 'success');
              setWonModalOpen(false);
              navigate(`/projects/${res.project.id}`);
            } catch (err: any) {
              pushToast(err.message, 'error');
            }
          }}
          className="space-y-3"
        >
          {leadQuotes.length === 0 ? (
            <p className="text-xs text-red-600 dark:text-red-400">
              No quotation uploaded yet. Upload a quotation in the Quotes tab before marking Won.
            </p>
          ) : (
            <select
              value={acceptedQId}
              onChange={(e) => setAcceptedQId(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
            >
              {leadQuotes.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.quotationNumber} v{q.version} — {formatINRFromPaise(q.amountPaise)} ({q.type})
                </option>
              ))}
            </select>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setWonModalOpen(false)} className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs">Cancel</button>
            <button type="submit" disabled={leadQuotes.length === 0} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
              Confirm Won &amp; open project
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={scheduleNextOpen} onClose={() => setScheduleNextOpen(false)} title="Schedule next follow-up (Rule 1)">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!currentUser) return;
            try {
              await leadsService.createFollowUp(
                { leadId: lead.id, dueAt: nextFollowUpAt, reason: nextFollowUpReason || 'Follow-up call' },
                currentUser
              );
              pushToast('Next follow-up scheduled.', 'success');
              setScheduleNextOpen(false);
            } catch (err: any) {
              pushToast(err.message, 'error');
            }
          }}
          className="space-y-3"
        >
          <div className="flex flex-wrap gap-1.5">
            {getQuickPickFollowUpDates().map((qd) => (
              <button
                key={qd.label}
                type="button"
                onClick={() => setNextFollowUpAt(qd.iso)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs ${nextFollowUpAt === qd.iso ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-text)]' : 'border-[var(--border-subtle)]'}`}
              >
                {qd.label}
              </button>
            ))}
          </div>
          <input
            value={nextFollowUpReason}
            onChange={(e) => setNextFollowUpReason(e.target.value)}
            placeholder="Reason (e.g., Check quote feedback)"
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setScheduleNextOpen(false)} className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs">Cancel</button>
            <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-[var(--brand)] px-4 py-2 text-xs font-semibold text-white">
              <Calendar className="h-3.5 w-3.5" /> Save follow-up
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
