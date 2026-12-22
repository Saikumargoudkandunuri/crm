import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useCRMStore } from '../store/useCRMStore';
import { formatINRFromPaise } from '../utils/format';
import {
  calculateProjectPaymentSummary,
  canViewReports,
  isReassignmentChurnFlagged,
  leadNeedsNextStep,
} from '../utils/rules';

export const ReportsPage: React.FC = () => {
  const { db, currentUser } = useCRMStore();

  if (!currentUser || !canViewReports(currentUser.role)) {
    return (
      <div className="mx-auto max-w-xl p-8 text-center">
        <h1 className="text-lg font-semibold">Reports restricted</h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Executive reports and dashboards are visible to Manager, CEO, and Administrator roles. Switch role in the top bar to preview.
        </p>
      </div>
    );
  }

  const stats = useMemo(() => {
    const nowMs = Date.now();
    const funnelStages = [
      'New',
      'Contacted',
      'Quote or Visit in progress',
      'Negotiation',
      'Won',
      'Lost',
    ] as const;

    const funnel = funnelStages.map((stage) => ({
      stage,
      count: db.leads.filter((l) => l.stage === stage).length,
    }));

    const needsNextStep = db.leads.filter((l) => leadNeedsNextStep(l, db.followUps)).length;
    const overdueFollowUps = db.followUps.filter(
      (f) => f.status === 'open' && new Date(f.dueAt).getTime() < nowMs
    ).length;

    const pendingByPerson = db.users
      .filter((u) => u.status === 'active')
      .map((u) => ({
        user: u,
        pending: db.pendingCalls.filter((c) => c.userId === u.id && !c.resolved).length,
        totalCalls: db.timeline.filter((e) => e.actorId === u.id && (e.type === 'outcome_saved' || e.type === 'call_clicked')).length,
        mistakes: db.timeline.filter((e) => e.actorId === u.id && e.type === 'call_mistake').length,
      }))
      .filter((r) => r.pending > 0 || r.totalCalls > 0);

    // Note quality metrics
    const savedOutcomes = db.pendingCalls.filter((c) => c.resolved && c.outcome !== 'Tapped by mistake');
    const shortNotes = savedOutcomes.filter((c) => (c.note?.trim().length || 0) < 25).length;
    const otherCount = savedOutcomes.filter((c) => c.outcome === 'Other').length;

    // Assignment churn flags
    const churnedLeads = db.leads.filter((l) => isReassignmentChurnFlagged(l.id, db.reassignmentLog));

    // Gate overrides & payment totals
    const totalContractPaise = db.projects.reduce((s, p) => s + p.contractValuePaise, 0);
    const totalReceivedPaise = db.payments.reduce((s, p) => s + p.amountPaise, 0);
    const gatedCount = db.projects.filter(
      (p) => !calculateProjectPaymentSummary(p, db.payments, db.settings.advanceGatePercent).gateMet
    ).length;
    const overriddenProjects = db.projects.filter((p) => Boolean(p.gateOverride));

    // Notification coverage
    const activeUsers = db.users.filter((u) => u.status === 'active');
    const notifGranted = activeUsers.filter((u) => u.notificationPermission === 'granted').length;
    const notifDenied = activeUsers.filter((u) => u.notificationPermission === 'denied').length;

    // Quotes sent vs won
    const uniqueQuoteNumbers = new Set(db.quotations.map((q) => q.quotationNumber)).size;
    const wonQuotes = new Set(db.quotations.filter((q) => q.status === 'Accepted').map((q) => q.quotationNumber)).size;

    return {
      funnel,
      needsNextStep,
      overdueFollowUps,
      pendingByPerson,
      shortNotes,
      otherCount,
      churnedLeads,
      totalContractPaise,
      totalReceivedPaise,
      gatedCount,
      overriddenProjects,
      notifGranted,
      notifDenied,
      activeCount: activeUsers.length,
      uniqueQuoteNumbers,
      wonQuotes,
    };
  }, [db]);

  const maxFunnel = Math.max(1, ...stats.funnel.map((f) => f.count));

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Executive Reports</h1>
        <p className="mt-0.5 text-sm text-[var(--text-muted)]">
          Viewing as {currentUser.role} · Click any metric to drill down into the underlying leads or projects.
        </p>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Link to="/followups" className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 hover:border-[var(--border-strong)]">
          <div className="text-xs text-[var(--text-muted)]">Needs next step</div>
          <div className="mt-1 font-mono-num text-2xl font-bold text-red-600 dark:text-red-400">{stats.needsNextStep}</div>
        </Link>
        <Link to="/followups" className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 hover:border-[var(--border-strong)]">
          <div className="text-xs text-[var(--text-muted)]">Overdue follow-ups</div>
          <div className="mt-1 font-mono-num text-2xl font-bold text-amber-600 dark:text-amber-400">{stats.overdueFollowUps}</div>
        </Link>
        <Link to="/projects" className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 hover:border-[var(--border-strong)]">
          <div className="text-xs text-[var(--text-muted)]">Payments received</div>
          <div className="mt-1 font-mono-num text-xl font-bold text-emerald-700 dark:text-emerald-400">
            {formatINRFromPaise(stats.totalReceivedPaise)}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
            of {formatINRFromPaise(stats.totalContractPaise)} · {stats.gatedCount} gated
          </div>
        </Link>
        <Link to="/team" className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 hover:border-[var(--border-strong)]">
          <div className="text-xs text-[var(--text-muted)]">Notification coverage</div>
          <div className="mt-1 font-mono-num text-2xl font-bold">{stats.notifGranted}/{stats.activeCount}</div>
          <div className="text-[11px] text-[var(--text-muted)]">{stats.notifDenied} denied</div>
        </Link>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Funnel */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Lead funnel by stage</h2>
            <span className="text-xs text-[var(--text-muted)]">
              Quotes won: {stats.wonQuotes}/{stats.uniqueQuoteNumbers}
            </span>
          </div>
          <div className="space-y-2.5">
            {stats.funnel.map((f) => (
              <Link key={f.stage} to={`/leads?stage=${encodeURIComponent(f.stage)}`} className="block group">
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-medium group-hover:text-[var(--brand-text)]">{f.stage}</span>
                  <span className="font-mono-num text-[var(--text-muted)]">{f.count}</span>
                </div>
                <div className="h-2 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--brand)] transition-all"
                    style={{ width: `${(f.count / maxFunnel) * 100}%` }}
                  />
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Calls & Pending Outcomes per person (includes CEO!) */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="border-b border-[var(--border-subtle)] px-5 py-3 text-sm font-semibold">
            Calls &amp; pending outcomes per person
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 text-[11px] text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-2">Staff</th>
                  <th className="px-4 py-2 text-right">Calls</th>
                  <th className="px-4 py-2 text-right">Pending outcome</th>
                  <th className="px-4 py-2 text-right">Mistakes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {stats.pendingByPerson.map((r) => (
                  <tr key={r.user.id}>
                    <td className="px-4 py-2.5">
                      <div className="font-medium">{r.user.fullName}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">{r.user.role}</div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-num">{r.totalCalls}</td>
                    <td className={`px-4 py-2.5 text-right font-mono-num font-semibold ${r.pending > 0 ? 'text-red-600 dark:text-red-400' : 'text-[var(--text-muted)]'}`}>
                      {r.pending}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-num">{r.mistakes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Note Quality & Assignment Churn */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3 text-xs">
          <h2 className="text-sm font-semibold">Call note quality &amp; churn flags</h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-[var(--bg-subtle)] p-3">
              <div className="text-[var(--text-muted)]">Short notes (&lt;25 chars)</div>
              <div className="mt-1 font-mono-num text-xl font-bold">{stats.shortNotes}</div>
            </div>
            <div className="rounded-lg bg-[var(--bg-subtle)] p-3">
              <div className="text-[var(--text-muted)]">&ldquo;Other&rdquo; outcome chosen</div>
              <div className="mt-1 font-mono-num text-xl font-bold">{stats.otherCount}</div>
            </div>
          </div>
          <div className="pt-2 border-t border-[var(--border-subtle)]">
            <div className="font-semibold mb-1.5">Assignment churn (&gt;3 reassignments / 24h)</div>
            {stats.churnedLeads.length === 0 ? (
              <p className="text-[var(--text-muted)]">No churn flags in the last 24 hours.</p>
            ) : (
              stats.churnedLeads.map((l) => (
                <Link key={l.id} to={`/leads/${l.id}`} className="flex justify-between py-1 text-amber-700 hover:underline dark:text-amber-400">
                  <span>{l.customerName} ({l.code})</span>
                  <span>Inspect →</span>
                </Link>
              ))
            )}
          </div>
        </div>

        {/* Payment Gate Overrides Audit */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3 text-xs">
          <h2 className="text-sm font-semibold">Payment gate overrides (CEO / Admin)</h2>
          {stats.overriddenProjects.length === 0 ? (
            <p className="text-[var(--text-muted)]">
              No active projects have overridden the {db.settings.advanceGatePercent}% advance gate.
            </p>
          ) : (
            stats.overriddenProjects.map((p) => (
              <Link key={p.id} to={`/projects/${p.id}`} className="block rounded-lg bg-amber-50 p-3 dark:bg-amber-950/40">
                <div className="font-semibold">{p.title} ({p.code})</div>
                <div className="text-[var(--text-secondary)]">
                  Overridden at {p.gateOverride?.receivedPercentAtOverride.toFixed(1)}% by {p.gateOverride?.actorRole} — {p.gateOverride?.reason}
                </div>
              </Link>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
