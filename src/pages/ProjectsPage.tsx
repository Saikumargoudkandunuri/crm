import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Lock,
  Plus,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { PaymentMode } from '../types/domain';
import { useCRMStore } from '../store/useCRMStore';
import { paymentsService } from '../services/paymentsService';
import { formatINRFromPaise, formatIST, rupeesToPaise } from '../utils/format';
import {
  calculateProjectPaymentSummary,
  canOverridePaymentGate,
  canRecordPayments,
  canSeePaymentAmounts,
} from '../utils/rules';
import { PaymentRing } from '../components/ui/PaymentRing';
import { Modal } from '../components/ui/Modal';

export const ProjectsPage: React.FC = () => {
  const { db, currentUser, pushToast } = useCRMStore();
  const { projectId } = useParams();
  const navigate = useNavigate();

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<PaymentMode>('NEFT / RTGS');
  const [payRef, setPayRef] = useState('');
  const [payError, setPayError] = useState('');

  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');

  const [reverseId, setReverseId] = useState<string | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const [reviseOpen, setReviseOpen] = useState(false);
  const [revisedVal, setRevisedVal] = useState('');
  const [revisedReason, setRevisedReason] = useState('');

  const showAmounts = currentUser ? canSeePaymentAmounts(currentUser.role) : true;
  const allowRecord = currentUser ? canRecordPayments(currentUser.role) : false;
  const allowOverride = currentUser ? canOverridePaymentGate(currentUser.role) : false;

  const activeProject = projectId
    ? db.projects.find((p) => p.id === projectId)
    : undefined;

  const activePayments = useMemo(
    () =>
      activeProject
        ? db.payments
            .filter((p) => p.projectId === activeProject.id)
            .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime())
        : [],
    [db.payments, activeProject]
  );

  // Project Detail View
  if (activeProject) {
    const sum = calculateProjectPaymentSummary(
      activeProject,
      db.payments,
      db.settings.advanceGatePercent
    );
    const salesOwner = db.users.find((u) => u.id === activeProject.salesOwnerId);
    const designer = db.users.find((u) => u.id === activeProject.designerId);
    const projectEvents = db.timeline
      .filter((e) => e.leadId === activeProject.leadId || e.projectId === activeProject.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 12);
    const stages = db.settings.projectStages;
    const currentIdx = stages.indexOf(activeProject.stage);

    const handleAdvanceStage = async (targetStage: string) => {
      if (!currentUser) return;
      try {
        await paymentsService.advanceProjectStage(activeProject.id, targetStage, currentUser);
        pushToast(`Project moved to "${targetStage}".`, 'success');
      } catch (err: any) {
        pushToast(err.message, 'error');
      }
    };

    const handleRecordPayment = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!currentUser) return;
      setPayError('');
      try {
        await paymentsService.recordPayment(
          {
            projectId: activeProject.id,
            amountPaise: rupeesToPaise(payAmount),
            date: new Date().toISOString(),
            mode: payMode,
            reference: payRef,
          },
          currentUser
        );
        pushToast('Payment recorded in integer paise.', 'success');
        setPayModalOpen(false);
        setPayAmount('');
        setPayRef('');
      } catch (err: any) {
        setPayError(err.message);
      }
    };

    return (
      <div className="mx-auto max-w-5xl space-y-5 p-4 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => navigate('/projects')}
              aria-label="Back to projects"
              className="mt-0.5 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-semibold tracking-tight">{activeProject.title}</h1>
                <span className="font-mono-num text-xs text-[var(--text-muted)]">{activeProject.code}</span>
              </div>
              <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                {activeProject.locality} · Quote {activeProject.acceptedQuotationLabel} · Sales:{' '}
                {salesOwner?.fullName || '—'} · Designer: {designer?.fullName || 'Unassigned'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/leads/${activeProject.leadId}`}
              className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium hover:bg-[var(--bg-hover)]"
            >
              View original lead
            </Link>
            {allowRecord && (
              <button
                type="button"
                onClick={() => setPayModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--brand)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--brand-hover)]"
              >
                <Plus className="h-3.5 w-3.5" /> Record payment
              </button>
            )}
          </div>
        </div>

        {/* Payment Gate Banner */}
        {!sum.gateMet ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-100">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <span>
                <strong>Waiting for advance:</strong>{' '}
                {showAmounts
                  ? `${formatINRFromPaise(sum.shortfallPaise)} more needed to unlock "Design in progress" (${db.settings.advanceGatePercent}% gate).`
                  : `Below ${db.settings.advanceGatePercent}% advance gate. Design cannot start until cleared.`}
              </span>
            </div>
            {allowOverride && (
              <button
                type="button"
                onClick={() => setOverrideOpen(true)}
                className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
              >
                Override gate (CEO/Admin)
              </button>
            )}
          </div>
        ) : activeProject.gateOverride ? (
          <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Gate overridden by <strong>{activeProject.gateOverride.actorRole}</strong> at{' '}
              {activeProject.gateOverride.receivedPercentAtOverride.toFixed(1)}% — &ldquo;
              {activeProject.gateOverride.reason}&rdquo;
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{db.settings.advanceGatePercent}% advance gate met — Design in progress unlocked.</span>
          </div>
        )}

        {/* Stage Stepper */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold">Project stage stepper</span>
            <span className="text-[11px] text-[var(--text-muted)]">Click a stage to advance</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {stages.map((st, idx) => {
              const isCurrent = idx === currentIdx;
              const isPast = idx < currentIdx;
              const designStartIdx = stages.indexOf('Design in progress');
              const isLocked = idx >= designStartIdx && !sum.gateMet;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => handleAdvanceStage(st)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    isCurrent
                      ? 'border-[var(--brand)] bg-[var(--brand)] text-white'
                      : isPast
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : isLocked
                          ? 'border-red-200 bg-red-50/50 text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-300'
                          : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {isLocked && <Lock className="h-3 w-3" />}
                  <span>{st}</span>
                </button>
              );
            })}
          </div>
          <div className="mt-3 rounded-lg border border-dashed border-[var(--border-strong)] px-3 py-2 text-xs text-[var(--text-muted)]">
            Add detailed tracking (coming soon) — production milestones &amp; site checklists plug in here in Phase 2.
          </div>
        </div>

        {/* Payments Ring & Summary */}
        <div className="grid gap-5 md:grid-cols-3">
          <div className="flex items-center gap-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 md:col-span-2">
            <PaymentRing
              percent={sum.percentReceived}
              gatePercent={db.settings.advanceGatePercent}
              hasOverride={Boolean(activeProject.gateOverride)}
              size={118}
            />
            {showAmounts ? (
              <div className="grid flex-1 grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                <div>
                  <div className="text-[var(--text-muted)]">Contract value</div>
                  <div className="mt-1 font-mono-num text-base font-bold">
                    {formatINRFromPaise(sum.contractValuePaise)}
                  </div>
                  {allowRecord && (
                    <button
                      type="button"
                      onClick={() => {
                        setRevisedVal(String(Math.round(sum.contractValuePaise / 100)));
                        setReviseOpen(true);
                      }}
                      className="mt-0.5 text-[11px] font-medium text-[var(--brand-text)] hover:underline"
                    >
                      Revise value
                    </button>
                  )}
                </div>
                <div>
                  <div className="text-[var(--text-muted)]">Received</div>
                  <div className="mt-1 font-mono-num text-base font-bold text-emerald-700 dark:text-emerald-400">
                    {formatINRFromPaise(sum.receivedPaise)}
                  </div>
                </div>
                <div>
                  <div className="text-[var(--text-muted)]">Balance</div>
                  <div className="mt-1 font-mono-num text-base font-bold">
                    {formatINRFromPaise(sum.balancePaise)}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <div className="text-sm font-semibold">
                  {sum.percentReceived.toFixed(1)}% advance received
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  As a Salesperson, payment amounts are hidden for privacy. You can track the percentage and gate status here.
                </p>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-xs space-y-2">
            <div className="font-semibold">Project files &amp; links</div>
            <p className="text-[var(--text-muted)]">
              Linked customer has {db.files.filter((f) => f.leadId === activeProject.leadId).length} file(s) and{' '}
              {db.quotations.filter((q) => q.leadId === activeProject.leadId).length} quotation version(s).
            </p>
            <Link
              to={`/leads/${activeProject.leadId}`}
              className="inline-block font-semibold text-[var(--brand-text)] hover:underline"
            >
              Open plans, site photos &amp; quotes →
            </Link>
          </div>
        </div>

        {/* Payments Ledger (hidden amounts for Salesperson) */}
        {showAmounts && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="border-b border-[var(--border-subtle)] px-4 py-3 text-sm font-semibold">
              Payment ledger (append-only reversals)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 text-[11px] text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-2">Date</th>
                    <th className="px-4 py-2">Mode</th>
                    <th className="px-4 py-2">Reference</th>
                    <th className="px-4 py-2">Recorded by</th>
                    <th className="px-4 py-2 text-right">Amount</th>
                    <th className="px-4 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {activePayments.map((pay) => {
                    const recBy = db.users.find((u) => u.id === pay.recordedById);
                    const alreadyReversed = activePayments.some((p) => p.reversesPaymentId === pay.id);
                    return (
                      <tr key={pay.id}>
                        <td className="px-4 py-2.5 tabular-nums">{formatIST(pay.date)}</td>
                        <td className="px-4 py-2.5">{pay.mode}</td>
                        <td className="px-4 py-2.5 font-mono-num">
                          {pay.reference}
                          {pay.reason && <div className="font-sans text-[11px] text-[var(--text-muted)]">{pay.reason}</div>}
                        </td>
                        <td className="px-4 py-2.5">{recBy?.fullName || 'Accounts'}</td>
                        <td className={`px-4 py-2.5 text-right font-mono-num font-semibold ${pay.amountPaise < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                          {formatINRFromPaise(pay.amountPaise, true)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {allowRecord && !pay.isReversal && !alreadyReversed && (
                            <button
                              type="button"
                              onClick={() => setReverseId(pay.id)}
                              className="inline-flex items-center gap-1 text-[11px] text-red-600 hover:underline dark:text-red-400"
                            >
                              <RotateCcw className="h-3 w-3" /> Reverse
                            </button>
                          )}
                          {alreadyReversed && <span className="text-[11px] text-[var(--text-muted)]">Reversed</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Recent Project Timeline */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="border-b border-[var(--border-subtle)] px-4 py-3 text-sm font-semibold">
            Project timeline
          </div>
          <div className="divide-y divide-[var(--border-subtle)] text-xs">
            {projectEvents.map((ev) => (
              <div key={ev.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-2.5">
                <div>
                  <span className="font-medium text-[var(--text-primary)]">{ev.summary}</span>
                  {ev.detail && <div className="text-[var(--text-muted)]">{ev.detail}</div>}
                </div>
                <span className="shrink-0 text-[11px] text-[var(--text-muted)] tabular-nums">
                  {ev.actorName} · {formatIST(ev.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Modals */}
        <Modal open={payModalOpen} onClose={() => setPayModalOpen(false)} title="Record payment">
          <form onSubmit={handleRecordPayment} className="space-y-3">
            <input
              required
              type="number"
              placeholder="Amount in Rs (e.g., 250000)"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-mono-num"
            />
            <select
              value={payMode}
              onChange={(e) => setPayMode(e.target.value as PaymentMode)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
            >
              {['UPI', 'NEFT / RTGS', 'IMPS', 'Cheque', 'Card', 'Cash'].map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <input
              required
              placeholder="UTR / Reference ID"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-mono-num"
            />
            {payError && <p className="text-xs text-red-600">{payError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPayModalOpen(false)} className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs">Cancel</button>
              <button type="submit" className="rounded-lg bg-[var(--brand)] px-4 py-2 text-xs font-semibold text-white">Save payment</button>
            </div>
          </form>
        </Modal>

        <Modal open={overrideOpen} onClose={() => setOverrideOpen(false)} title="Override advance payment gate (CEO / Admin)">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!currentUser) return;
              try {
                await paymentsService.overridePaymentGate(activeProject.id, overrideReason, currentUser);
                pushToast('Payment gate overridden and logged on CEO dashboard.', 'warning');
                setOverrideOpen(false);
                setOverrideReason('');
              } catch (err: any) {
                pushToast(err.message, 'error');
              }
            }}
            className="space-y-3"
          >
            <div className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              This override is permanently recorded and surfaced on the CEO dashboard.
            </div>
            <textarea
              required
              rows={3}
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="Mandatory reason (min 10 characters)..."
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOverrideOpen(false)} className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs">Cancel</button>
              <button type="submit" className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white">Confirm override</button>
            </div>
          </form>
        </Modal>

        <Modal open={Boolean(reverseId)} onClose={() => setReverseId(null)} title="Reverse payment entry">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!currentUser || !reverseId) return;
              try {
                await paymentsService.reversePayment(reverseId, reverseReason, currentUser);
                pushToast('Reversal entry recorded.', 'info');
                setReverseId(null);
                setReverseReason('');
              } catch (err: any) {
                pushToast(err.message, 'error');
              }
            }}
            className="space-y-3"
          >
            <textarea
              required
              rows={2}
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="Reason for reversal (min 8 chars)..."
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReverseId(null)} className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs">Cancel</button>
              <button type="submit" className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white">Post reversal</button>
            </div>
          </form>
        </Modal>

        <Modal open={reviseOpen} onClose={() => setReviseOpen(false)} title="Revise contract value">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!currentUser) return;
              try {
                await paymentsService.reviseContractValue(
                  activeProject.id,
                  rupeesToPaise(revisedVal),
                  revisedReason,
                  currentUser
                );
                pushToast('Contract value revised & % recalculated.', 'success');
                setReviseOpen(false);
              } catch (err: any) {
                pushToast(err.message, 'error');
              }
            }}
            className="space-y-3"
          >
            <input
              required
              type="number"
              value={revisedVal}
              onChange={(e) => setRevisedVal(e.target.value)}
              placeholder="New contract value (Rs)"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-mono-num"
            />
            <input
              required
              value={revisedReason}
              onChange={(e) => setRevisedReason(e.target.value)}
              placeholder="Reason for revision"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReviseOpen(false)} className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs">Cancel</button>
              <button type="submit" className="rounded-lg bg-[var(--brand)] px-4 py-2 text-xs font-semibold text-white">Update value</button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  // Projects List View
  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
        <p className="mt-0.5 text-sm text-[var(--text-muted)]">
          Won deals tracked separately from sales leads · {db.settings.advanceGatePercent}% advance gate enforced before Design in progress.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {db.projects.map((p) => {
          const sum = calculateProjectPaymentSummary(p, db.payments, db.settings.advanceGatePercent);
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => navigate(`/projects/${p.id}`)}
              className="flex flex-col gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left hover:border-[var(--border-strong)] transition-colors"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-mono-num text-[11px] text-[var(--text-muted)]">{p.code}</div>
                  <div className="truncate text-sm font-semibold text-[var(--text-primary)]">{p.title}</div>
                  <div className="text-xs text-[var(--text-secondary)]">{p.locality} · {p.stage}</div>
                </div>
                <PaymentRing
                  percent={sum.percentReceived}
                  gatePercent={db.settings.advanceGatePercent}
                  hasOverride={Boolean(p.gateOverride)}
                  size={68}
                  strokeWidth={7}
                />
              </div>
              <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-xs">
                {showAmounts ? (
                  <>
                    <span className="font-mono-num font-semibold">{formatINRFromPaise(sum.contractValuePaise)}</span>
                    <span className={sum.gateMet ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-red-600 dark:text-red-400 font-medium'}>
                      {sum.gateMet ? 'Gate cleared' : `${formatINRFromPaise(sum.shortfallPaise)} needed`}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-[var(--text-muted)]">Advance received</span>
                    <span className="font-mono-num font-semibold">{sum.percentReceived.toFixed(1)}%</span>
                  </>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
