import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useCRMStore } from '../../store/useCRMStore';

export const ToastHost: React.FC = () => {
  const { toasts, dismissToast } = useCRMStore();
  if (toasts.length === 0) return null;

  return (
    <div
      className="no-print fixed right-4 bottom-20 z-[60] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2 md:bottom-5"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const icon =
          t.tone === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : t.tone === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          ) : t.tone === 'warning' ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          ) : (
            <Info className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
          );
        return (
          <div
            key={t.id}
            className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] shadow-[var(--shadow-sm)] animate-slide-up"
          >
            <div className="mt-0.5">{icon}</div>
            <p className="flex-1 text-[13px] leading-snug">{t.message}</p>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss notification"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
