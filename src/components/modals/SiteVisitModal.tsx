import React, { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useCRMStore } from '../../store/useCRMStore';
import { leadsService } from '../../services/leadsService';
import { formatIST, getQuickPickFollowUpDates } from '../../utils/format';
import { findSiteVisitConflict } from '../../utils/rules';
import { Modal } from '../ui/Modal';

interface SiteVisitModalProps {
  open: boolean;
  leadId: string;
  onClose: () => void;
}

export const SiteVisitModal: React.FC<SiteVisitModalProps> = ({ open, leadId, onClose }) => {
  const { db, currentUser, pushToast } = useCRMStore();
  const quick = useMemo(() => getQuickPickFollowUpDates(), [open]);
  const [assigneeId, setAssigneeId] = useState(currentUser?.id || '');
  const [scheduledAt, setScheduledAt] = useState(quick[1]?.iso || '');
  const [toBeFixed, setToBeFixed] = useState(false);
  const [followUpAt, setFollowUpAt] = useState(quick[0]?.iso || '');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const activeUsers = db.users.filter((u) => u.status === 'active');
  const conflict = !toBeFixed ? findSiteVisitConflict(assigneeId, scheduledAt, db.siteVisits) : undefined;

  const toLocal = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setError('');
    try {
      const res = await leadsService.assignSiteVisit(
        {
          leadId,
          assigneeId: assigneeId || currentUser.id,
          scheduledAt: toBeFixed ? null : scheduledAt,
          toBeFixedFollowUpAt: toBeFixed ? followUpAt : undefined,
          reason,
        },
        currentUser
      );
      if (res.conflictWarning) pushToast(res.conflictWarning, 'warning');
      else pushToast('Site visit assigned & logged to timeline.', 'success');
      onClose();
    } catch (err: any) {
      setError(err.message || 'Could not assign site visit.');
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Who will do the site visit?" subtitle="Lead owner does not change. Every assignment is logged.">
      <form onSubmit={handleAssign} className="space-y-3.5">
        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Assignee</label>
          <select
            value={assigneeId || currentUser?.id || ''}
            onChange={(e) => setAssigneeId(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
          >
            {currentUser && <option value={currentUser.id}>Myself ({currentUser.fullName})</option>}
            {activeUsers
              .filter((u) => u.id !== currentUser?.id)
              .map((u) => (
                <option key={u.id} value={u.id}>{u.fullName} ({u.role})</option>
              ))}
          </select>
        </div>

        <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <input type="checkbox" checked={toBeFixed} onChange={(e) => setToBeFixed(e.target.checked)} />
          Date and time to be fixed (requires follow-up)
        </label>

        {!toBeFixed ? (
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Visit date &amp; time (IST)</label>
            <input
              type="datetime-local"
              value={toLocal(scheduledAt)}
              onChange={(e) => e.target.value && setScheduledAt(new Date(e.target.value).toISOString())}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
            />
          </div>
        ) : (
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Follow-up to fix date</label>
            <input
              type="datetime-local"
              value={toLocal(followUpAt)}
              onChange={(e) => e.target.value && setFollowUpAt(new Date(e.target.value).toISOString())}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
            />
          </div>
        )}

        {conflict && (
          <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/60 dark:text-amber-100">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>Warning: assignee has another visit within 2 hours ({formatIST(conflict.scheduledAt!)}).</span>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Note / reason (optional)</label>
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g., Bring laser meter & brass swatch box"
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
          />
        </div>

        {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium">
            Cancel
          </button>
          <button type="submit" className="rounded-lg bg-[var(--brand)] px-4 py-2 text-xs font-semibold text-white">
            Assign site visit
          </button>
        </div>
      </form>
    </Modal>
  );
};
