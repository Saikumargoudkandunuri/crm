import React, { useMemo, useState } from 'react';
import { FollowUp, LostReason } from '../../types/domain';
import { useCRMStore } from '../../store/useCRMStore';
import { leadsService } from '../../services/leadsService';
import { getQuickPickFollowUpDates } from '../../utils/format';
import { LOST_REASONS } from '../../utils/rules';
import { Modal } from '../ui/Modal';

interface CompleteFollowUpModalProps {
  followUp: FollowUp | null;
  onClose: () => void;
}

export const CompleteFollowUpModal: React.FC<CompleteFollowUpModalProps> = ({
  followUp,
  onClose,
}) => {
  const { db, currentUser, pushToast } = useCRMStore();
  const quick = useMemo(() => getQuickPickFollowUpDates(), [followUp]);

  const [mode, setMode] = useState<'next_followup' | 'won' | 'lost'>('next_followup');
  const [nextAt, setNextAt] = useState(quick[0]?.iso || '');
  const [reason, setReason] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [lostReason, setLostReason] = useState<LostReason>('Price');
  const [lostNote, setLostNote] = useState('');
  const [acceptedQId, setAcceptedQId] = useState('');
  const [error, setError] = useState('');

  if (!followUp) return null;
  const lead = db.leads.find((l) => l.id === followUp.leadId);
  const quotes = db.quotations.filter((q) => q.leadId === followUp.leadId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setError('');
    try {
      await leadsService.completeFollowUp(
        followUp.id,
        {
          mode,
          nextFollowUpAt: mode === 'next_followup' ? nextAt : undefined,
          nextFollowUpReason: reason,
          isWaitingForCustomer: waiting,
          acceptedQuotationId: acceptedQId || lead?.acceptedQuotationId || quotes[quotes.length - 1]?.id,
          lostReason,
          lostNote,
        },
        currentUser
      );
      pushToast('Follow-up completed cleanly.', 'success');
      onClose();
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <Modal
      open={Boolean(followUp)}
      onClose={onClose}
      title={`Complete follow-up — ${lead?.customerName || ''}`}
      subtitle="Rule 1: Choose the next follow-up, Won, or Lost before completing."
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[var(--bg-subtle)] p-1">
          {[
            { id: 'next_followup' as const, label: 'Schedule next' },
            { id: 'won' as const, label: 'Won' },
            { id: 'lost' as const, label: 'Lost' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`rounded-md py-2 text-xs font-medium ${
                mode === m.id
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {mode === 'next_followup' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {quick.map((qd) => (
                <button
                  key={qd.label}
                  type="button"
                  onClick={() => setNextAt(qd.iso)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs ${nextAt === qd.iso ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-text)]' : 'border-[var(--border-subtle)]'}`}
                >
                  {qd.label}
                </button>
              ))}
            </div>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Next follow-up reason"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
            />
            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input type="checkbox" checked={waiting} onChange={(e) => setWaiting(e.target.checked)} />
              Waiting for customer (sets revert-by date)
            </label>
          </div>
        )}

        {mode === 'won' && (
          <div>
            {quotes.length === 0 ? (
              <p className="text-xs text-red-600">Upload a quotation first before marking Won.</p>
            ) : (
              <select
                value={acceptedQId || quotes[quotes.length - 1]?.id}
                onChange={(e) => setAcceptedQId(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
              >
                {quotes.map((q) => (
                  <option key={q.id} value={q.id}>{q.quotationNumber} v{q.version}</option>
                ))}
              </select>
            )}
          </div>
        )}

        {mode === 'lost' && (
          <div className="space-y-2.5">
            <select
              value={lostReason}
              onChange={(e) => setLostReason(e.target.value as LostReason)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
            >
              {LOST_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <input
              value={lostNote}
              onChange={(e) => setLostNote(e.target.value)}
              placeholder={lostReason === 'Other' ? 'Note required (min 10 chars)' : 'Optional note'}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
            />
          </div>
        )}

        {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs">Cancel</button>
          <button type="submit" className="rounded-lg bg-[var(--brand)] px-4 py-2 text-xs font-semibold text-white">Complete</button>
        </div>
      </form>
    </Modal>
  );
};
