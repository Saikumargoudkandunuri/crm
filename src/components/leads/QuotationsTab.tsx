import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  GitCompare,
  Layers,
  Map as MapIcon,
  Plus,
  Upload,
} from 'lucide-react';
import { FileAttachmentType, FileRecord, Quotation, QuotationType } from '../../types/domain';
import { useCRMStore } from '../../store/useCRMStore';
import { quotationsService } from '../../services/quotationsService';
import { filesService } from '../../services/filesService';
import { formatINRFromPaise, formatIST, rupeesToPaise } from '../../utils/format';
import { canEditLeadsAndLogCalls } from '../../utils/rules';
import { Modal } from '../ui/Modal';

interface QuotationsTabProps {
  leadId: string;
  onOpenViewer: (files: FileRecord[], initialIndex: number) => void;
}

export const QuotationsTab: React.FC<QuotationsTabProps> = ({ leadId, onOpenViewer }) => {
  const { db, currentUser, pushToast } = useCRMStore();
  const lead = db.leads.find((l) => l.id === leadId);
  const canEdit = currentUser ? canEditLeadsAndLogCalls(currentUser.role) : false;

  const [uploadOpen, setUploadOpen] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  // Upload form
  const [qNum, setQNum] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<QuotationType>('Plan-based estimate');
  const [revisionNote, setRevisionNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const grouped = useMemo(() => {
    const list = db.quotations
      .filter((q) => q.leadId === leadId)
      .sort((a, b) => a.version - b.version);
    const map = new Map<string, Quotation[]>();
    list.forEach((q) => {
      if (!map.has(q.quotationNumber)) map.set(q.quotationNumber, []);
      map.get(q.quotationNumber)!.push(q);
    });
    return Array.from(map.entries());
  }, [db.quotations, leadId]);

  const handleQuickAttach = async (quotationId: string, attachType: FileAttachmentType, f: File) => {
    if (!currentUser || !lead) return;
    try {
      const rec = await filesService.uploadFile(
        {
          file: f,
          fileName: f.name,
          leadId: lead.id,
          customerId: lead.customerId,
          quotationId,
          type: attachType,
        },
        currentUser
      );
      pushToast(`Attached "${rec.name}" to quote.`, 'success');
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleUploadQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !lead) return;
    setError('');
    setSaving(true);
    try {
      let uploadedFileId: string | undefined;
      if (file) {
        const fRec = await filesService.uploadFile(
          {
            file,
            fileName: file.name,
            leadId: lead.id,
            customerId: lead.customerId,
            type: 'Other',
            note: `Quotation document ${qNum}`,
          },
          currentUser
        );
        uploadedFileId = fRec.id;
      }
      const res = await quotationsService.uploadQuotation(
        {
          leadId: lead.id,
          quotationNumber: qNum,
          amountPaise: rupeesToPaise(amount),
          type,
          revisionNote: revisionNote || undefined,
          fileName: file?.name,
          fileId: uploadedFileId,
        },
        currentUser
      );
      if (res.warnings.length > 0) {
        pushToast(res.warnings[0], 'warning');
      } else {
        pushToast(`Uploaded ${res.quotation.quotationNumber} v${res.quotation.version}. Follow-up scheduled.`, 'success');
      }
      setUploadOpen(false);
      setQNum('');
      setAmount('');
      setRevisionNote('');
      setFile(null);
    } catch (err: any) {
      setError(err.message || 'Upload failed.');
    } finally {
      setSaving(false);
    }
  };

  const toggleCompare = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 2 ? [prev[1], id] : [...prev, id]
    );
  };

  const comparedQuotes = compareIds
    .map((id) => db.quotations.find((q) => q.id === id))
    .filter(Boolean) as Quotation[];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-[var(--text-muted)]">
          Every version is preserved oldest to newest. Green chips indicate attached files.
        </div>
        <div className="flex items-center gap-2">
          {compareIds.length === 2 && (
            <button
              type="button"
              onClick={() => setCompareOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--brand)] px-3 py-1.5 text-xs font-medium text-[var(--brand-text)] hover:bg-[var(--brand-soft)]"
            >
              <GitCompare className="h-3.5 w-3.5" />
              Compare (2)
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={() => {
                setQNum(grouped[0]?.[0] || `Q-0${140 + db.quotations.length}`);
                setUploadOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--brand)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--brand-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              Upload quote
            </button>
          )}
        </div>
      </div>

      {grouped.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-8 text-center">
          <div className="text-sm font-medium">No quotations uploaded yet</div>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Upload a plan-based estimate before the site visit, or a final site-based quote after measurements.
          </p>
        </div>
      ) : (
        grouped.map(([num, versions]) => {
          const allLeadFiles = db.files.filter((f) => f.leadId === leadId);
          const plans = allLeadFiles.filter((f) => f.type === 'House plan / floor plan');
          const photos = allLeadFiles.filter((f) => f.type === 'Site visit photo');
          const renders = allLeadFiles.filter((f) => f.type === 'Design render');
          const latestQ = versions[versions.length - 1];

          return (
            <div key={num} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="font-mono-num text-sm font-semibold">{num}</span>
                  <span className="text-xs text-[var(--text-muted)]">
                    {versions.length} version{versions.length > 1 ? 's' : ''}
                  </span>
                </div>

                {/* Required Green File Chips (grey with Add when none) */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { label: 'Plans', files: plans, icon: MapIcon, type: 'House plan / floor plan' as FileAttachmentType },
                    { label: 'Site photos', files: photos, icon: Camera, type: 'Site visit photo' as FileAttachmentType },
                    { label: 'Renders', files: renders, icon: Layers, type: 'Design render' as FileAttachmentType },
                  ].map((chip) => {
                    const has = chip.files.length > 0;
                    if (has) {
                      return (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => onOpenViewer(chip.files, 0)}
                          className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 transition-colors"
                        >
                          <chip.icon className="h-3.5 w-3.5" />
                          <span>{chip.label}</span>
                          <span className="font-mono-num font-semibold">{chip.files.length}</span>
                        </button>
                      );
                    }
                    return (
                      <label
                        key={chip.label}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <chip.icon className="h-3 w-3" />
                        <span>Add {chip.label.toLowerCase()}</span>
                        <input
                          type="file"
                          accept="image/*,.pdf"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleQuickAttach(latestQ.id, chip.type, f);
                          }}
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Versions table (oldest to newest) */}
              <div className="divide-y divide-[var(--border-subtle)]">
                {versions.map((q, idx) => {
                  const prev = idx > 0 ? versions[idx - 1] : undefined;
                  const delta = prev ? q.amountPaise - prev.amountPaise : 0;
                  const uploader = db.users.find((u) => u.id === q.uploadedById);
                  const selectedForCompare = compareIds.includes(q.id);
                  return (
                    <div key={q.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-xs">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={selectedForCompare}
                          onChange={() => toggleCompare(q.id)}
                          aria-label={`Select ${q.quotationNumber} v${q.version} to compare`}
                          className="mt-0.5"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                              v{q.version} {q.isCurrent ? '(current)' : ''}
                            </span>
                            <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                            <span className="text-[var(--text-secondary)]">{q.type}</span>
                            <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                            <span className={q.status === 'Accepted' ? 'font-semibold text-emerald-700 dark:text-emerald-400' : 'text-[var(--text-muted)]'}>
                              {q.status}
                            </span>
                          </div>
                          {q.revisionNote && (
                            <p className="text-[var(--text-secondary)]">{q.revisionNote}</p>
                          )}
                          <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                            {uploader?.fullName || 'Staff'} · {formatIST(q.uploadedAt)}
                            {q.fileName ? ` · ${q.fileName}` : ''}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <div className="font-mono-num text-sm font-semibold text-[var(--text-primary)]">
                          {formatINRFromPaise(q.amountPaise)}
                        </div>
                        {prev && delta !== 0 && (
                          <div className={`font-mono-num text-[11px] ${delta > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                            {formatINRFromPaise(delta, true)} vs v{prev.version}
                          </div>
                        )}
                        {canEdit && q.status !== 'Accepted' && q.status !== 'Archived' && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (!currentUser) return;
                              await quotationsService.updateQuotationStatus(q.id, 'Accepted', currentUser);
                              pushToast(`${q.quotationNumber} v${q.version} marked Accepted.`, 'success');
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Mark accepted
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })
      )}

      {/* Upload Quotation Modal */}
      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload quotation version"
        subtitle="Version numbers are assigned by the service layer to prevent overwrites."
      >
        <form onSubmit={handleUploadQuote} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Quotation number</label>
              <input
                required
                value={qNum}
                onChange={(e) => setQNum(e.target.value)}
                placeholder="Q-0140"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Amount (INR)</label>
              <input
                required
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="1245000"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Quote type</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as QuotationType)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
            >
              <option value="Plan-based estimate">Plan-based estimate</option>
              <option value="Site-based quote">Site-based quote (supersedes plan estimate)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Revision note (required if revising an existing number)
            </label>
            <textarea
              rows={2}
              value={revisionNote}
              onChange={(e) => setRevisionNote(e.target.value)}
              placeholder="What did the customer change from the previous version?"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
            />
          </div>

          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-4 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]">
            <Upload className="h-4 w-4" />
            <span>{file ? file.name : 'Attach quotation PDF or image (optional)'}</span>
            <input
              type="file"
              accept=".pdf,image/*"
              className="hidden"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </label>
          <p className="text-[11px] text-[var(--text-muted)]">
            Images are compressed automatically in the browser. PDFs are stored as uploaded; server-side PDF optimization will be added with the backend.
          </p>

          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setUploadOpen(false)} className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="rounded-lg bg-[var(--brand)] px-4 py-2 text-xs font-semibold text-white">
              {saving ? 'Uploading...' : 'Save new version'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Side-by-side Compare Modal */}
      <Modal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        title="Compare quotation versions"
        maxWidthClass="max-w-2xl"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {comparedQuotes.map((q) => (
            <div key={q.id} className="rounded-xl border border-[var(--border-subtle)] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono-num text-sm font-bold">{q.quotationNumber} v{q.version}</span>
                <span className="text-xs text-[var(--text-muted)]">{q.status}</span>
              </div>
              <div className="font-mono-num text-xl font-bold text-[var(--text-primary)]">
                {formatINRFromPaise(q.amountPaise)}
              </div>
              <div className="text-xs text-[var(--text-secondary)]">{q.type}</div>
              <div className="text-xs text-[var(--text-muted)]">
                {q.revisionNote || 'Initial version'}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                {formatIST(q.uploadedAt)}
              </div>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
};
