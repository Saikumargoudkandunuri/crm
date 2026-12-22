import React, { useMemo, useState } from 'react';
import { FileText, Upload } from 'lucide-react';
import { FileAttachmentType, FileRecord } from '../../types/domain';
import { useCRMStore } from '../../store/useCRMStore';
import { filesService } from '../../services/filesService';
import { formatBytes, formatIST } from '../../utils/format';
import { canEditLeadsAndLogCalls } from '../../utils/rules';

const TYPES: FileAttachmentType[] = [
  'House plan / floor plan',
  'Site visit photo',
  'Design render',
  'Measurement sheet',
  'Other',
];

interface FilesTabProps {
  leadId: string;
  onOpenViewer: (files: FileRecord[], index: number) => void;
}

export const FilesTab: React.FC<FilesTabProps> = ({ leadId, onOpenViewer }) => {
  const { db, currentUser, pushToast } = useCRMStore();
  const lead = db.leads.find((l) => l.id === leadId);
  const [uploadType, setUploadType] = useState<FileAttachmentType>('Site visit photo');
  const [busy, setBusy] = useState(false);

  const files = useMemo(
    () =>
      db.files
        .filter((f) => f.leadId === leadId)
        .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()),
    [db.files, leadId]
  );

  const canUpload =
    currentUser &&
    (canEditLeadsAndLogCalls(currentUser.role) ||
      currentUser.role === 'Designer' ||
      currentUser.role === 'Accounts');

  const handleUpload = async (fileList: FileList | null) => {
    if (!fileList || !lead || !currentUser) return;
    setBusy(true);
    try {
      for (const file of Array.from(fileList)) {
        const rec = await filesService.uploadFile(
          {
            file,
            fileName: file.name,
            leadId: lead.id,
            customerId: lead.customerId,
            type: uploadType,
          },
          currentUser
        );
        const savedMsg =
          rec.storedSizeBytes < rec.originalSizeBytes
            ? `${formatBytes(rec.originalSizeBytes)} to ${formatBytes(rec.storedSizeBytes)}`
            : formatBytes(rec.storedSizeBytes);
        pushToast(`Saved "${rec.name}" (${savedMsg})`, 'success');
      }
    } catch (err: any) {
      pushToast(err.message || 'File upload rejected.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {canUpload && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/50 p-3">
          <select
            value={uploadType}
            onChange={(e) => setUploadType(e.target.value as FileAttachmentType)}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
          >
            {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--brand)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--brand-hover)]">
            <Upload className="h-3.5 w-3.5" />
            {busy ? 'Compressing...' : 'Upload files'}
            <input
              type="file"
              multiple
              accept="image/*,.pdf"
              className="hidden"
              onChange={(e) => handleUpload(e.target.files)}
            />
          </label>
          <span className="text-[11px] text-[var(--text-muted)]">
            Images resized max 2000px &amp; compressed locally. Duplicate files rejected by hash.
          </span>
        </div>
      )}

      {files.length === 0 ? (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--text-muted)]">
          No files uploaded for this lead yet.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {files.map((f, idx) => {
            const uploader = db.users.find((u) => u.id === f.uploadedById);
            const isPdf = f.mimeType === 'application/pdf';
            const thumb = f.thumbUrl || f.assetUrl;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onOpenViewer(files, idx)}
                className="group overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-left hover:border-[var(--border-strong)] transition-colors"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--bg-subtle)] flex items-center justify-center">
                  {!isPdf && thumb ? (
                    <img
                      src={thumb}
                      alt={f.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <FileText className="h-8 w-8 text-[var(--text-muted)]" />
                  )}
                </div>
                <div className="p-3 space-y-0.5">
                  <div className="truncate text-xs font-semibold text-[var(--text-primary)]">{f.name}</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">{f.type}</div>
                  <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    {f.storedSizeBytes < f.originalSizeBytes
                      ? `${formatBytes(f.originalSizeBytes)} → ${formatBytes(f.storedSizeBytes)}`
                      : formatBytes(f.storedSizeBytes)}{' '}
                    · {uploader?.fullName || 'Staff'} · {formatIST(f.uploadedAt)}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
