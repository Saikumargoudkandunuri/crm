import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Mic,
  MicOff,
  PhoneCall,
  Upload,
} from 'lucide-react';
import { CallOutcomeType, LostReason } from '../../types/domain';
import { useCRMStore } from '../../store/useCRMStore';
import { leadsService } from '../../services/leadsService';
import { filesService } from '../../services/filesService';
import { formatIST, getQuickPickFollowUpDates, rupeesToPaise } from '../../utils/format';
import { findSiteVisitConflict, LOST_REASONS, suggestNoAnswerRetry } from '../../utils/rules';
import { Modal } from '../ui/Modal';

const OUTCOME_CHIPS: CallOutcomeType[] = [
  'Spoke',
  'No answer',
  'Busy / call back later',
  'Asked for quote',
  'House plan received',
  'Site visit asked',
  'Quote sent',
  'Negotiating',
  'Not interested',
  'Wrong number',
  'Won',
  'Lost',
  'Other',
  'Tapped by mistake',
];

function toDatetimeLocalValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const CallOutcomeModal: React.FC = () => {
  const {
    db,
    currentUser,
    pendingCallForUser,
    outcomeModalOpen,
    closeOutcomeModal,
    pushToast,
  } = useCRMStore();

  const lead = pendingCallForUser
    ? db.leads.find((l) => l.id === pendingCallForUser.leadId)
    : undefined;

  const quickDates = useMemo(() => getQuickPickFollowUpDates(), [outcomeModalOpen]);
  const activeUsers = useMemo(() => db.users.filter((u) => u.status === 'active'), [db.users]);

  const [outcome, setOutcome] = useState<CallOutcomeType>('Spoke');
  const [note, setNote] = useState('');
  const [nextFollowUpAt, setNextFollowUpAt] = useState(quickDates[0]?.iso || '');
  const [isWaitingForCustomer, setIsWaitingForCustomer] = useState(false);

  // Conditional fields
  const [quoteBasis, setQuoteBasis] = useState<'plan' | 'site'>('plan');
  const [quoteOwnerId, setQuoteOwnerId] = useState(currentUser?.id || '');
  const [quoteDueDate, setQuoteDueDate] = useState(quickDates[1]?.iso || '');
  const [housePlanAttached, setHousePlanAttached] = useState(false);
  const [uploadingPlan, setUploadingPlan] = useState(false);

  const [siteVisitAssigneeId, setSiteVisitAssigneeId] = useState(currentUser?.id || '');
  const [siteVisitDate, setSiteVisitDate] = useState(quickDates[1]?.iso || '');
  const [siteVisitToBeFixed, setSiteVisitToBeFixed] = useState(false);

  const [quoteNumber, setQuoteNumber] = useState('');
  const [quoteVersion, setQuoteVersion] = useState('v1');
  const [quoteAmount, setQuoteAmount] = useState('');

  const [lostReason, setLostReason] = useState<LostReason>('Price');
  const [lostNote, setLostNote] = useState('');

  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [listening, setListening] = useState(false);

  useEffect(() => {
    if (outcomeModalOpen && currentUser) {
      setQuoteOwnerId(currentUser.id);
      setSiteVisitAssigneeId(currentUser.id);
      setError('');
      setNote('');
      setOutcome('Spoke');
      setHousePlanAttached(false);
      setNextFollowUpAt(getQuickPickFollowUpDates()[0].iso);
    }
  }, [outcomeModalOpen, currentUser]);

  const noAnswerSuggestion = useMemo(() => {
    if (!lead) return null;
    return suggestNoAnswerRetry(lead.noAnswerCount, db.settings);
  }, [lead, db.settings]);

  useEffect(() => {
    if (outcome === 'No answer' && noAnswerSuggestion) {
      setNextFollowUpAt(noAnswerSuggestion.suggestedIso);
    }
  }, [outcome, noAnswerSuggestion]);

  const visitConflict = useMemo(() => {
    if (outcome !== 'Site visit asked' || siteVisitToBeFixed || !siteVisitDate) return undefined;
    return findSiteVisitConflict(siteVisitAssigneeId, siteVisitDate, db.siteVisits);
  }, [outcome, siteVisitToBeFixed, siteVisitDate, siteVisitAssigneeId, db.siteVisits]);

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

  const handleVoiceToggle = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    if (listening) {
      setListening(false);
      return;
    }
    try {
      const rec = new SR();
      rec.lang = 'en-IN';
      rec.interimResults = false;
      rec.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript || '';
        setNote((prev) => (prev ? `${prev} ${transcript}` : transcript));
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const handleHousePlanUpload = async (file: File) => {
    if (!lead || !currentUser) return;
    setUploadingPlan(true);
    setError('');
    try {
      await filesService.uploadFile(
        {
          file,
          fileName: file.name,
          leadId: lead.id,
          customerId: lead.customerId,
          type: 'House plan / floor plan',
        },
        currentUser
      );
      setHousePlanAttached(true);
      pushToast(`House plan "${file.name}" attached and processed.`, 'success');
    } catch (e: any) {
      setError(e.message || 'Could not upload house plan.');
    } finally {
      setUploadingPlan(false);
    }
  };

  if (!outcomeModalOpen || !pendingCallForUser || !lead || !currentUser) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await leadsService.resolveCallOutcome(
        {
          pendingCallId: pendingCallForUser.id,
          leadId: lead.id,
          outcome,
          note,
          nextFollowUpAt: nextFollowUpAt || undefined,
          isWaitingForCustomer,
          quoteBasis,
          quoteOwnerId,
          quoteDueDate,
          housePlanAttached,
          siteVisitAssigneeId,
          siteVisitDate: siteVisitToBeFixed ? null : siteVisitDate,
          siteVisitToBeFixedFollowUpAt: siteVisitToBeFixed ? nextFollowUpAt : undefined,
          quoteNumber,
          quoteVersion,
          quoteAmountRupees: quoteAmount ? rupeesToPaise(quoteAmount) / 100 : undefined,
          lostReason,
          lostNote,
        },
        currentUser
      );
      pushToast(`Call outcome "${outcome}" saved for ${lead.customerName}.`, 'success');
      closeOutcomeModal();
    } catch (err: any) {
      setError(err.message || 'Could not save call outcome.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={outcomeModalOpen}
      onClose={closeOutcomeModal}
      title={`Call outcome required — ${lead.customerName}`}
      subtitle={`Started ${formatIST(pendingCallForUser.startedAt)} · Dismissing keeps the red banner active and locks your next call.`}
      maxWidthClass="max-w-2xl"
      dismissable={false}
    >
      <form onSubmit={handleSave} className="space-y-4">
        <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <PhoneCall className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <span className="truncate font-medium">
              {lead.code} · {lead.locality} · {lead.propertyType}
            </span>
          </div>
          <span className="shrink-0 font-mono-num text-[var(--text-muted)]">{lead.phone}</span>
        </div>

        {/* Outcome Chips */}
        <div>
          <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-2">
            What happened on the call?
          </label>
          <div className="flex flex-wrap gap-1.5">
            {OUTCOME_CHIPS.map((chip) => {
              const active = outcome === chip;
              return (
                <button
                  key={chip}
                  type="button"
                  onClick={() => {
                    setOutcome(chip);
                    setError('');
                  }}
                  className={`min-h-[38px] rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? chip === 'Tapped by mistake'
                        ? 'border-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-100'
                        : 'border-[var(--brand)] bg-[var(--brand)] text-white'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {chip}
                </button>
              );
            })}
          </div>
        </div>

        {/* Conditional Fields */}
        {outcome === 'Asked for quote' && (
          <div className="grid gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 sm:grid-cols-3">
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">Basis</label>
              <select
                value={quoteBasis}
                onChange={(e) => setQuoteBasis(e.target.value as 'plan' | 'site')}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
              >
                <option value="plan">Plan-based estimate</option>
                <option value="site">After site visit</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">Prepared by</label>
              <select
                value={quoteOwnerId}
                onChange={(e) => setQuoteOwnerId(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
              >
                {activeUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.id === currentUser.id ? `Myself (${u.fullName})` : `${u.fullName} (${u.role})`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">Due date (IST)</label>
              <input
                type="datetime-local"
                value={toDatetimeLocalValue(quoteDueDate)}
                onChange={(e) => setQuoteDueDate(new Date(e.target.value).toISOString())}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
              />
            </div>
          </div>
        )}

        {outcome === 'House plan received' && (
          <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium hover:bg-[var(--bg-hover)]">
                <Upload className="h-3.5 w-3.5" />
                {uploadingPlan ? 'Compressing & saving...' : housePlanAttached ? 'House plan attached' : 'Upload house plan (image/PDF)'}
                <input
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleHousePlanUpload(f);
                  }}
                />
              </label>
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={housePlanAttached}
                  onChange={(e) => setHousePlanAttached(e.target.checked)}
                />
                Plan received via WhatsApp link
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">Who prepares quote?</label>
                <select
                  value={quoteOwnerId}
                  onChange={(e) => setQuoteOwnerId(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
                >
                  {activeUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.id === currentUser.id ? `Myself (${u.fullName})` : `${u.fullName} (${u.role})`}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">Due date</label>
                <input
                  type="datetime-local"
                  value={toDatetimeLocalValue(quoteDueDate)}
                  onChange={(e) => setQuoteDueDate(new Date(e.target.value).toISOString())}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
                />
              </div>
            </div>
          </div>
        )}

        {outcome === 'Site visit asked' && (
          <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
            <div className="text-xs font-semibold">Who will do the site visit?</div>
            <div className="grid gap-3 sm:grid-cols-2">
              <select
                value={siteVisitAssigneeId}
                onChange={(e) => setSiteVisitAssigneeId(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
              >
                <option value={currentUser.id}>Myself ({currentUser.fullName})</option>
                {activeUsers
                  .filter((u) => u.id !== currentUser.id)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName} ({u.role})
                    </option>
                  ))}
              </select>
              {!siteVisitToBeFixed && (
                <input
                  type="datetime-local"
                  value={toDatetimeLocalValue(siteVisitDate)}
                  onChange={(e) => setSiteVisitDate(new Date(e.target.value).toISOString())}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
                />
              )}
            </div>
            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={siteVisitToBeFixed}
                onChange={(e) => setSiteVisitToBeFixed(e.target.checked)}
              />
              Date &amp; time to be fixed (will schedule follow-up below)
            </label>
            {visitConflict && (
              <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/60 dark:text-amber-100">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Conflict warning: assignee already has another visit within 2 hours ({formatIST(visitConflict.scheduledAt!)}).
                </span>
              </div>
            )}
          </div>
        )}

        {outcome === 'Quote sent' && (
          <div className="grid gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 sm:grid-cols-3">
            <input
              placeholder="Quotation no. (Q-0140)"
              value={quoteNumber}
              onChange={(e) => setQuoteNumber(e.target.value)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
            />
            <input
              placeholder="Version (v1)"
              value={quoteVersion}
              onChange={(e) => setQuoteVersion(e.target.value)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
            />
            <input
              type="number"
              placeholder="Amount (Rs)"
              value={quoteAmount}
              onChange={(e) => setQuoteAmount(e.target.value)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs font-mono-num"
            />
          </div>
        )}

        {(outcome === 'Not interested' || outcome === 'Lost') && (
          <div className="grid gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">Lost reason</label>
              <select
                value={lostReason}
                onChange={(e) => setLostReason(e.target.value as LostReason)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
              >
                {LOST_REASONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                Lost note {lostReason === 'Other' ? '(min 10 chars)' : '(optional)'}
              </label>
              <input
                value={lostNote}
                onChange={(e) => setLostNote(e.target.value)}
                placeholder="Reason detail..."
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
              />
            </div>
          </div>
        )}

        {/* Next follow-up date quick picks */}
        {['Spoke', 'No answer', 'Busy / call back later', 'Negotiating', 'Quote sent', 'Other'].includes(outcome) ||
        (outcome === 'Site visit asked' && siteVisitToBeFixed) ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[var(--text-secondary)]">
                Next follow-up (IST)
                {outcome === 'No answer' && noAnswerSuggestion && (
                  <span className="ml-2 font-normal text-amber-700 dark:text-amber-300">
                    Suggested: {noAnswerSuggestion.label}
                  </span>
                )}
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                <input
                  type="checkbox"
                  checked={isWaitingForCustomer}
                  onChange={(e) => setIsWaitingForCustomer(e.target.checked)}
                />
                Waiting for customer (revert-by date)
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {quickDates.map((qd) => (
                <button
                  key={qd.label}
                  type="button"
                  onClick={() => setNextFollowUpAt(qd.iso)}
                  className={`min-h-[36px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    nextFollowUpAt === qd.iso
                      ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-text)]'
                      : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {qd.label}
                </button>
              ))}
              <input
                type="datetime-local"
                aria-label="Pick custom follow-up date and time"
                value={toDatetimeLocalValue(nextFollowUpAt)}
                onChange={(e) => {
                  if (e.target.value) setNextFollowUpAt(new Date(e.target.value).toISOString());
                }}
                className="min-h-[36px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs"
              />
            </div>
          </div>
        ) : null}

        {/* Mandatory Note with Voice Microphone */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="call-outcome-note" className="text-xs font-semibold text-[var(--text-secondary)]">
              What the customer said {outcome === 'Tapped by mistake' ? '(optional)' : '(min 15 characters)'}
            </label>
            <div className="flex items-center gap-2">
              <span className={`font-mono-num text-[11px] ${note.trim().length >= 15 || outcome === 'Tapped by mistake' ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--text-muted)]'}`}>
                {note.trim().length}/15
              </span>
              {speechSupported && (
                <button
                  type="button"
                  onClick={handleVoiceToggle}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium ${
                    listening
                      ? 'border-red-500 bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                      : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  {listening ? 'Listening...' : 'Voice note'}
                </button>
              )}
            </div>
          </div>
          <textarea
            id="call-outcome-note"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Summarize scope, budget feedback, objections, or agreed next steps..."
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--brand)] focus:outline-none"
          />
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800 dark:bg-red-950/60 dark:text-red-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={closeOutcomeModal}
            className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            Dismiss for now (stays locked)
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] rounded-xl bg-[var(--brand)] px-5 text-sm font-semibold text-white hover:bg-[var(--brand-hover)] disabled:opacity-60 transition-colors"
          >
            {saving ? 'Saving...' : 'Save outcome'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
