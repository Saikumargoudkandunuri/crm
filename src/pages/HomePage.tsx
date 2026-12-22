import React, { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Clock,
  Phone,
  PhoneCall,
} from 'lucide-react';
import { useCRMStore } from '../store/useCRMStore';
import { leadsService } from '../services/leadsService';
import { formatINRFromPaise, formatIST, getFirstName, relativeMinutesLabel } from '../utils/format';
import {
  calculateProjectPaymentSummary,
  canSeePaymentAmounts,
  isPendingCallAlertable,
  leadNeedsNextStep,
} from '../utils/rules';
import { Avatar } from '../components/ui/Avatar';

export const HomePage: React.FC = () => {
  const { db, currentUser, pendingCallForUser, openOutcomeModal, pushToast } = useCRMStore();
  const navigate = useNavigate();

  const metrics = useMemo(() => {
    const nowMs = Date.now();
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const needsNextStep = db.leads.filter((l) => leadNeedsNextStep(l, db.followUps));
    const newPool = db.leads.filter((l) => l.stage === 'New' && !l.ownerId);
    const overdue = db.followUps.filter(
      (f) => f.status === 'open' && new Date(f.dueAt).getTime() < nowMs
    );
    const dueToday = db.followUps.filter(
      (f) =>
        f.status === 'open' &&
        new Date(f.dueAt).getTime() >= nowMs &&
        new Date(f.dueAt).getTime() <= todayEnd.getTime()
    );
    const pendingCallsAll = db.pendingCalls.filter((c) => !c.resolved);
    const overduePending = pendingCallsAll.filter((c) =>
      isPendingCallAlertable(c, db.settings.pendingCallAlertMinutes)
    );
    return { needsNextStep, newPool, overdue, dueToday, pendingCallsAll, overduePending };
  }, [db]);

  const heroLead = useMemo(() => {
    if (pendingCallForUser) {
      return db.leads.find((l) => l.id === pendingCallForUser.leadId);
    }
    const firstOverdue = metrics.overdue[0];
    if (firstOverdue) return db.leads.find((l) => l.id === firstOverdue.leadId);
    if (metrics.needsNextStep[0]) return metrics.needsNextStep[0];
    return db.leads.find((l) => l.stage === 'Negotiation') || db.leads[0];
  }, [db.leads, metrics, pendingCallForUser]);

  const recentActivity = useMemo(
    () =>
      [...db.timeline]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 8),
    [db.timeline]
  );

  const gatedProjects = useMemo(
    () =>
      db.projects.filter(
        (p) =>
          !calculateProjectPaymentSummary(p, db.payments, db.settings.advanceGatePercent).gateMet
      ),
    [db.projects, db.payments, db.settings.advanceGatePercent]
  );

  const handleHeroCall = async () => {
    if (!heroLead || !currentUser) return;
    if (pendingCallForUser) {
      openOutcomeModal(pendingCallForUser.leadId);
      return;
    }
    try {
      await leadsService.startCall(heroLead.id, currentUser, 'crm_tap');
      openOutcomeModal(heroLead.id);
    } catch (e: any) {
      pushToast(e.message, 'error');
    }
  };

  const showAmounts = currentUser ? canSeePaymentAmounts(currentUser.role) : true;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      {/* Greeting */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Good day, {currentUser ? getFirstName(currentUser.fullName) : 'Team'}
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-muted)]">
            Metal &amp; More Interiors · Hyderabad · {formatIST(new Date())}
          </p>
        </div>
        <Link
          to="/settings?tab=checks"
          className="text-xs font-medium text-[var(--brand-text)] hover:underline"
        >
          Run 14 demo checks →
        </Link>
      </div>

      {/* Next Action Hero Card */}
      {heroLead && (
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-xs)] md:flex-row md:items-center">
          <div className="min-w-0 space-y-1">
            <div className="text-xs font-semibold text-[var(--brand-text)]">
              {pendingCallForUser ? 'Action required — Call outcome pending' : 'Next action'}
            </div>
            <h2 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              {heroLead.customerName}
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              {heroLead.locality} · {heroLead.propertyType} · {heroLead.requirement}
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              Last note: {heroLead.lastNote}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              onClick={handleHeroCall}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-white transition-colors ${
                pendingCallForUser ? 'bg-red-600 hover:bg-red-700' : 'bg-[var(--brand)] hover:bg-[var(--brand-hover)]'
              }`}
            >
              {pendingCallForUser ? <PhoneCall className="h-4 w-4" /> : <Phone className="h-4 w-4" />}
              {pendingCallForUser ? 'Log outcome' : `Call ${getFirstName(heroLead.customerName)}`}
            </button>
            <button
              type="button"
              onClick={() => navigate(`/leads/${heroLead.id}`)}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-4 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              Open <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Action Counters Row (clickable drill-downs) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: 'Overdue follow-ups',
            value: metrics.overdue.length,
            tone: metrics.overdue.length > 0 ? 'text-red-600 dark:text-red-400' : 'text-[var(--text-primary)]',
            to: '/followups',
          },
          {
            label: 'Due today',
            value: metrics.dueToday.length,
            tone: 'text-[var(--text-primary)]',
            to: '/followups',
          },
          {
            label: 'New pool',
            value: metrics.newPool.length,
            tone: 'text-[var(--brand-text)]',
            to: '/leads?stage=New',
          },
          {
            label: 'Calls awaiting outcome',
            value: metrics.pendingCallsAll.length,
            tone: metrics.pendingCallsAll.length > 0 ? 'text-red-600 dark:text-red-400' : 'text-[var(--text-primary)]',
            to: '/followups',
          },
        ].map((card) => (
          <Link
            key={card.label}
            to={card.to}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 hover:border-[var(--border-strong)] transition-colors"
          >
            <div className="text-xs text-[var(--text-muted)]">{card.label}</div>
            <div className={`mt-1.5 font-mono-num text-2xl font-bold ${card.tone}`}>
              {card.value}
            </div>
          </Link>
        ))}
      </div>

      {/* Main Split: Alerts & Recent Activity + Projects Gate Summary */}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-5">
          {/* Rule Violations Alert List */}
          {(metrics.needsNextStep.length > 0 || metrics.overduePending.length > 0) && (
            <div className="rounded-xl border border-red-200 bg-red-50/60 p-4 dark:border-red-900/50 dark:bg-red-950/30 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-start gap-2 text-xs font-semibold text-red-800 dark:text-red-300">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Items breaking rules ({metrics.needsNextStep.length} missing next step · {metrics.overduePending.length} pending calls &gt;{db.settings.pendingCallAlertMinutes}m)
                  </span>
                </span>
                <Link to="/followups" className="shrink-0 text-xs font-medium text-red-700 underline dark:text-red-300">
                  Resolve all
                </Link>
              </div>
              <div className="divide-y divide-red-200/70 dark:divide-red-900/40 text-xs">
                {metrics.overduePending.map((pc) => {
                  const l = db.leads.find((x) => x.id === pc.leadId);
                  const u = db.users.find((x) => x.id === pc.userId);
                  return (
                    <div key={pc.id} className="flex items-center justify-between gap-2 py-2">
                      <span>
                        <strong>{u?.fullName}</strong> ({u?.role}) has a pending call on <strong>{l?.customerName}</strong>
                      </span>
                      <span className="font-mono-num text-red-700 dark:text-red-300 shrink-0">
                        {relativeMinutesLabel(pc.startedAt)}
                      </span>
                    </div>
                  );
                })}
                {metrics.needsNextStep.map((l) => (
                  <Link key={l.id} to={`/leads/${l.id}`} className="flex items-center justify-between gap-2 py-2 hover:underline">
                    <span>
                      <strong>{l.customerName}</strong> ({l.locality}) — Needs next step
                    </span>
                    <span className="text-[11px] text-red-700 dark:text-red-300">Open →</span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Recent Activity */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
              <h3 className="text-sm font-semibold">Recent activity</h3>
              <Link to="/leads" className="text-xs font-medium text-[var(--brand-text)] hover:underline">
                View all leads
              </Link>
            </div>
            <div className="divide-y divide-[var(--border-subtle)]">
              {recentActivity.map((ev) => {
                const lead = db.leads.find((l) => l.id === ev.leadId);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => lead && navigate(`/leads/${lead.id}`)}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <Avatar name={ev.actorName} color={ev.actorRole === 'System' ? '#475569' : '#312e81'} size="xs" className="mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                        {ev.summary}
                      </div>
                      <div className="truncate text-xs text-[var(--text-muted)]">
                        {lead?.customerName || 'Workspace'} · {ev.actorName} ({ev.actorRole})
                      </div>
                    </div>
                    <span className="shrink-0 text-[11px] text-[var(--text-muted)] tabular-nums">
                      {relativeMinutesLabel(ev.createdAt)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Rail: Projects & Advance Gate */}
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <Briefcase className="h-4 w-4 text-[var(--text-muted)]" />
                Waiting for {db.settings.advanceGatePercent}% advance
              </h3>
              <Link to="/projects" className="text-xs font-medium text-[var(--brand-text)] hover:underline">
                All
              </Link>
            </div>
            <div className="divide-y divide-[var(--border-subtle)]">
              {gatedProjects.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-[var(--text-muted)]">
                  All active projects have cleared the advance gate.
                </div>
              ) : (
                gatedProjects.map((p) => {
                  const sum = calculateProjectPaymentSummary(p, db.payments, db.settings.advanceGatePercent);
                  return (
                    <Link
                      key={p.id}
                      to={`/projects/${p.id}`}
                      className="block px-4 py-3 hover:bg-[var(--bg-hover)] transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold">{p.title}</span>
                        <span className="font-mono-num text-xs font-bold text-red-600 dark:text-red-400">
                          {sum.percentReceived.toFixed(0)}%
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                        {p.code} · {p.stage}
                        {showAmounts && ` · ${formatINRFromPaise(sum.shortfallPaise)} needed`}
                      </div>
                    </Link>
                  );
                })
              )}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              Keyboard shortcuts
            </div>
            <div className="space-y-1.5 text-[11px] text-[var(--text-secondary)]">
              <div className="flex justify-between"><span>Global search</span><kbd className="font-mono">⌘K / /</kbd></div>
              <div className="flex justify-between"><span>New lead</span><kbd className="font-mono">N</kbd></div>
              <div className="flex justify-between"><span>Move list selection</span><kbd className="font-mono">J / K</kbd></div>
              <div className="flex justify-between"><span>Log a call on lead</span><kbd className="font-mono">L</kbd></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
