import React, { useMemo, useState } from 'react';
import { Printer, Send } from 'lucide-react';
import { TimelineCategory } from '../../types/domain';
import { useCRMStore } from '../../store/useCRMStore';
import { leadsService } from '../../services/leadsService';
import { formatIST } from '../../utils/format';
import { Avatar } from '../ui/Avatar';

const FILTERS: Array<TimelineCategory | 'ALL'> = [
  'ALL',
  'Calls',
  'Notes',
  'Quotes',
  'Visits',
  'Assignments',
  'Files',
];

export const TimelineTab: React.FC<{ leadId: string }> = ({ leadId }) => {
  const { db, currentUser, pushToast } = useCRMStore();
  const [filter, setFilter] = useState<TimelineCategory | 'ALL'>('ALL');
  const [noteText, setNoteText] = useState('');
  const [saving, setSaving] = useState(false);

  const events = useMemo(() => {
    return db.timeline
      .filter((e) => e.leadId === leadId && (filter === 'ALL' || e.category === filter))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [db.timeline, leadId, filter]);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !noteText.trim()) return;
    setSaving(true);
    try {
      await leadsService.addNote(leadId, noteText, currentUser);
      setNoteText('');
      pushToast('Note added to append-only timeline.', 'success');
    } catch (err: any) {
      pushToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Add Note */}
      <form onSubmit={handleAddNote} className="no-print flex gap-2">
        <input
          value={noteText}
          onChange={(e) => setNoteText(e.target.value)}
          placeholder="Add an immutable note to the timeline..."
          className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm focus:border-[var(--brand)] focus:outline-none"
        />
        <button
          type="submit"
          disabled={saving || !noteText.trim()}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--brand)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--brand-hover)] disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          Log
        </button>
      </form>

      {/* Filter Bar & Print */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1 rounded-lg bg-[var(--bg-subtle)] p-1">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                filter === f
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {f === 'ALL' ? 'All' : f}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
        >
          <Printer className="h-3.5 w-3.5" />
          Print
        </button>
      </div>

      {/* Append-only Events */}
      <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] print-container">
        {events.length === 0 ? (
          <div className="px-4 py-10 text-center text-xs text-[var(--text-muted)]">
            No timeline events in this category yet.
          </div>
        ) : (
          events.map((ev) => {
            const user = db.users.find((u) => u.id === ev.actorId);
            return (
              <div key={ev.id} className="print-break-avoid flex gap-3 px-4 py-3">
                <Avatar
                  name={ev.actorName}
                  color={ev.actorRole === 'System' ? '#475569' : user?.avatarColor || '#312e81'}
                  size="sm"
                  className="mt-0.5"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                    <div className="text-[13px] font-medium text-[var(--text-primary)]">
                      {ev.summary}
                    </div>
                    <span className="shrink-0 text-[11px] text-[var(--text-muted)] tabular-nums">
                      {formatIST(ev.createdAt)}
                    </span>
                  </div>
                  {ev.detail && (
                    <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {ev.detail}
                    </p>
                  )}
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                    <span className="font-medium text-[var(--text-secondary)]">{ev.actorName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{ev.actorRole}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{ev.source}</span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
