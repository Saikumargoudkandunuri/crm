import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Calendar, CheckCircle2, Clock, PhoneCall } from 'lucide-react';
import { FollowUp } from '../types/domain';
import { useCRMStore } from '../store/useCRMStore';
import { leadsService } from '../services/leadsService';
import { formatIST, getQuickPickFollowUpDates } from '../utils/format';
import { leadNeedsNextStep } from '../utils/rules';
import { CompleteFollowUpModal } from '../components/modals/CompleteFollowUpModal';

export const FollowUpsPage: React.FC = () => {
  const { db, currentUser, openOutcomeModal, pushToast } = useCRMStore();
  const navigate = useNavigate();
  const [completing, setCompleting] = useState<FollowUp | null>(null);

  const groups = useMemo(() => {
    const nowMs = Date.now();
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const needsNextStep = db.leads.filter((l) => leadNeedsNextStep(l, db.followUps));
    const pendingCalls = db.pendingCalls.filter((c) => !c.resolved);

    const open = db.followUps
      .filter((f) => f.status === 'open')
      .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());

    const overdue = open.filter((f) => new Date(f.dueAt).getTime() < nowMs);
    const today = open.filter(
      (f) => new Date(f.dueAt).getTime() >= nowMs && new Date(f.dueAt).getTime() <= endOfToday.getTime()
    );
    const upcoming = open.filter((f) => new Date(f.dueAt).getTime() > endOfToday.getTime());

    return { needsNextStep, pendingCalls, overdue, today, upcoming };
  }, [db]);

  const quickAddFollowUp = async (leadId: string) => {
    if (!currentUser) return;
    await leadsService.createFollowUp(
      { leadId, dueAt: getQuickPickFollowUpDates()[0].iso, reason: 'Scheduled from Needs next step queue' },
      currentUser
    );
    pushToast('Follow-up scheduled for Rule 1 compliance.', 'success');
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Follow-ups</h1>
        <p className="mt-0.5 text-sm text-[var(--text-muted)]">
          Rule 1 &amp; Rule 2 queue: items breaking discipline stay pinned at the top.
        </p>
      </div>

      {/* 1. CALL OUTCOME PENDING */}
      {groups.pendingCalls.length > 0 && (
        <section className="rounded-xl border border-red-300 bg-red-50/70 overflow-hidden dark:border-red-900/60 dark:bg-red-950/35">
          <div className="flex items-center gap-2 border-b border-red-200 px-4 py-2.5 text-xs font-semibold text-red-800 dark:border-red-900/50 dark:text-red-300">
            <PhoneCall className="h-4 w-4" />
            Call outcome pending ({groups.pendingCalls.length})
          </div>
          <div className="divide-y divide-red-200/70 dark:divide-red-900/40">
            {groups.pendingCalls.map((pc) => {
              const lead = db.leads.find((l) => l.id === pc.leadId);
              const caller = db.users.find((u) => u.id === pc.userId);
              const isMine = pc.userId === currentUser?.id;
              return (
                <div key={pc.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                  <div>
                    <button
                      type="button"
                      onClick={() => lead && navigate(`/leads/${lead.id}`)}
                      className="font-semibold text-[var(--text-primary)] hover:underline"
                    >
                      {lead?.customerName || 'Unknown lead'}
                    </button>
                    <div className="text-[var(--text-secondary)]">
                      Caller: <strong>{caller?.fullName}</strong> ({pc.userRole}) · Started {formatIST(pc.startedAt)}
                    </div>
                  </div>
                  {isMine ? (
                    <button
                      type="button"
                      onClick={() => openOutcomeModal(pc.leadId)}
                      className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-700"
                    >
                      Log outcome
                    </button>
                  ) : (
                    <span className="text-[11px] font-medium text-red-700 dark:text-red-300">
                      Locked for {caller?.fullName.split(' ')[0]}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. NEEDS NEXT STEP */}
      {groups.needsNextStep.length > 0 && (
        <section className="rounded-xl border border-red-300 bg-red-50/70 overflow-hidden dark:border-red-900/60 dark:bg-red-950/35">
          <div className="flex items-center gap-2 border-b border-red-200 px-4 py-2.5 text-xs font-semibold text-red-800 dark:border-red-900/50 dark:text-red-300">
            <AlertTriangle className="h-4 w-4" />
            Needs next step ({groups.needsNextStep.length})
          </div>
          <div className="divide-y divide-red-200/70 dark:divide-red-900/40">
            {groups.needsNextStep.map((l) => (
              <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                <div>
                  <button
                    type="button"
                    onClick={() => navigate(`/leads/${l.id}`)}
                    className="font-semibold text-[var(--text-primary)] hover:underline"
                  >
                    {l.customerName} ({l.code})
                  </button>
                  <div className="text-[var(--text-secondary)]">
                    {l.stage} · {l.locality} {l.inManagerPool ? '· Moved to Manager Pool' : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => quickAddFollowUp(l.id)}
                  className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-700"
                >
                  <Calendar className="h-3.5 w-3.5" /> Schedule next
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. OVERDUE, TODAY, UPCOMING */}
      {[
        { title: 'Overdue', items: groups.overdue, accent: 'text-red-700 dark:text-red-400' },
        { title: 'Today', items: groups.today, accent: 'text-amber-700 dark:text-amber-400' },
        { title: 'Upcoming', items: groups.upcoming, accent: 'text-[var(--text-secondary)]' },
      ].map((sec) => (
        <section key={sec.title} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
          <div className={`flex items-center gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5 text-xs font-semibold ${sec.accent}`}>
            <Clock className="h-3.5 w-3.5" />
            {sec.title} ({sec.items.length})
          </div>
          {sec.items.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-[var(--text-muted)]">
              Nothing in {sec.title.toLowerCase()}.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {sec.items.map((fu) => {
                const lead = db.leads.find((l) => l.id === fu.leadId);
                const owner = db.users.find((u) => u.id === fu.ownerId);
                return (
                  <div key={fu.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => lead && navigate(`/leads/${lead.id}`)}
                        className="font-semibold text-[var(--text-primary)] hover:underline"
                      >
                        {lead?.customerName || 'Lead'}
                      </button>
                      <span className="ml-2 text-[var(--text-muted)] tabular-nums">
                        {formatIST(fu.dueAt)}
                      </span>
                      <div className="mt-0.5 truncate text-[var(--text-secondary)]">
                        {fu.reason} {owner ? `· ${owner.fullName}` : ''}
                        {fu.isWaitingForCustomer ? ' · Waiting for customer' : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCompleting(fu)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 font-medium hover:bg-[var(--bg-hover)]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Complete
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ))}

      <CompleteFollowUpModal followUp={completing} onClose={() => setCompleting(null)} />
    </div>
  );
};
