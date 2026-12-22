import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, FileText, X, ZoomIn, ZoomOut } from 'lucide-react';
import { FileRecord } from '../../types/domain';
import { filesService } from '../../services/filesService';
import { useCRMStore } from '../../store/useCRMStore';
import { formatBytes, formatIST } from '../../utils/format';

interface FileViewerModalProps {
  files: FileRecord[];
  initialIndex: number;
  onClose: () => void;
}

export const FileViewerModal: React.FC<FileViewerModalProps> = ({
  files,
  initialIndex,
  onClose,
}) => {
  const { db } = useCRMStore();
  const [idx, setIdx] = useState(initialIndex);
  const [url, setUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  const file = files[idx];
  const uploader = db.users.find((u) => u.id === file?.uploadedById);

  useEffect(() => {
    setZoom(1);
    if (!file) return;
    let active = true;
    filesService.resolveFileUrl(file).then((resolved) => {
      if (active) setUrl(resolved);
    });
    return () => {
      active = false;
    };
  }, [file]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setIdx((i) => Math.min(files.length - 1, i + 1));
      if (e.key === 'ArrowLeft') setIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [files.length, onClose]);

  if (!file) return null;

  const isPdf = file.mimeType === 'application/pdf';

  return (
    <div
      className="fixed inset-0 z-[80] flex flex-col bg-slate-950/92 text-white animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={`Viewing ${file.name}`}
    >
      {/* Top Toolbar */}
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold">{file.name}</div>
          <div className="text-[11px] text-slate-300 tabular-nums">
            {file.type} · {uploader?.fullName || 'Staff'} · {formatIST(file.uploadedAt)} ·{' '}
            {file.storedSizeBytes < file.originalSizeBytes
              ? `${formatBytes(file.originalSizeBytes)} → ${formatBytes(file.storedSizeBytes)}`
              : formatBytes(file.storedSizeBytes)}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {!isPdf && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                aria-label="Zoom out"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
                aria-label="Zoom in"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
            </>
          )}
          {url && (
            <a
              href={url}
              download={file.name}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/10 px-3 text-xs font-medium hover:bg-white/20"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Download</span>
            </a>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close viewer"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="relative flex flex-1 items-center justify-center overflow-auto p-4">
        {files.length > 1 && idx > 0 && (
          <button
            type="button"
            onClick={() => setIdx(idx - 1)}
            aria-label="Previous file"
            className="absolute left-3 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/50 hover:bg-black/75"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}

        {isPdf ? (
          <div className="flex flex-col items-center gap-3 text-center max-w-md rounded-2xl bg-slate-900 p-8 border border-white/10">
            <FileText className="h-12 w-12 text-amber-400" />
            <div className="text-sm font-semibold">{file.name}</div>
            <p className="text-xs text-slate-300">
              PDF stored unmodified ({formatBytes(file.storedSizeBytes)}). Server-side PDF optimization will be added with the backend.
            </p>
            {url && (
              <a
                href={url}
                download={file.name}
                className="rounded-lg bg-white px-4 py-2 text-xs font-semibold text-slate-900"
              >
                Download PDF
              </a>
            )}
          </div>
        ) : url ? (
          <img
            src={url}
            alt={file.name}
            referrerPolicy="no-referrer"
            className="max-h-full max-w-full rounded-lg object-contain transition-transform duration-150"
            style={{ transform: `scale(${zoom})` }}
          />
        ) : (
          <div className="text-xs text-slate-400">Loading preview...</div>
        )}

        {files.length > 1 && idx < files.length - 1 && (
          <button
            type="button"
            onClick={() => setIdx(idx + 1)}
            aria-label="Next file"
            className="absolute right-3 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/50 hover:bg-black/75"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Counter strip */}
      {files.length > 1 && (
        <div className="flex items-center justify-center gap-2 border-t border-white/10 py-2.5 text-xs text-slate-300 tabular-nums">
          {idx + 1} / {files.length}
        </div>
      )}
    </div>
  );
};
