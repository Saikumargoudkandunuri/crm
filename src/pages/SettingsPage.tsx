import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bell, CheckCircle2, Play, RotateCcw, XCircle } from 'lucide-react';
import { DemoCheckResult } from '../types/domain';
import { useCRMStore } from '../store/useCRMStore';
import { settingsService } from '../services/settingsService';
import { resetDemoDatabase } from '../services/storage';
import { filesService, StorageStats } from '../services/filesService';
import { notificationsService } from '../services/notificationsService';
import { runAllDemoChecks } from '../services/demoChecksService';
import { formatBytes } from '../utils/format';

export const SettingsPage: React.FC = () => {
  const { db, currentUser, pushToast } = useCRMStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'checks' ? 'checks' : 'general';

  const [storage, setStorage] = useState<StorageStats | null>(null);
  const [checks, setChecks] = useState<DemoCheckResult[] | null>(null);
  const [runningChecks, setRunningChecks] = useState(false);

  useEffect(() => {
    filesService.getStorageStats().then(setStorage);
  }, [db.files.length]);

  const s = db.settings;

  const handleRunChecks = async () => {
    setRunningChecks(true);
    try {
      const res = await runAllDemoChecks();
      setChecks(res);
      const passed = res.filter((r) => r.passed).length;
      pushToast(`Demo checks complete: ${passed}/${res.length} passed.`, passed === res.length ? 'success' : 'warning');
    } finally {
      setRunningChecks(false);
    }
  };

  const handleReset = async () => {
    await resetDemoDatabase();
    pushToast('Demo data reset to initial Hyderabad seed state.', 'info');
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Settings &amp; Demo Checks</h1>
          <p className="mt-0.5 text-sm text-[var(--text-muted)]">
            Configure CRM rules, notification hours, storage, and run automated acceptance checks.
          </p>
        </div>
        <div className="flex gap-1 rounded-lg bg-[var(--bg-subtle)] p-1 text-xs">
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className={`rounded-md px-3 py-1.5 font-medium ${activeTab === 'general' ? 'bg-[var(--bg-surface)] shadow-xs' : 'text-[var(--text-muted)]'}`}
          >
            Configuration
          </button>
          <button
            type="button"
            onClick={() => setSearchParams({ tab: 'checks' })}
            className={`rounded-md px-3 py-1.5 font-medium ${activeTab === 'checks' ? 'bg-[var(--bg-surface)] shadow-xs' : 'text-[var(--text-muted)]'}`}
          >
            Run demo checks
          </button>
        </div>
      </div>

      {activeTab === 'checks' ? (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">14-Point Acceptance Verification</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Executes directly against the real service layer using a safe snapshot/restore wrapper.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRunChecks}
              disabled={runningChecks}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--brand)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--brand-hover)] disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              {runningChecks ? 'Running checks...' : 'Run all 14 checks'}
            </button>
          </div>

          {checks && (
            <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] overflow-hidden">
              {checks.map((c) => (
                <div key={c.id} className="flex items-start gap-3 px-4 py-3 text-xs">
                  {c.passed ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-[var(--text-primary)]">
                      {c.id}. {c.title}
                    </div>
                    <div className="text-[var(--text-secondary)]">{c.detail}</div>
                  </div>
                  <span className={`shrink-0 font-mono-num text-[11px] font-semibold ${c.passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                    {c.passed ? 'PASS' : 'FAIL'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Rule Thresholds */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
            <h2 className="text-sm font-semibold">Rules &amp; Thresholds</h2>
            <div className="grid gap-4 sm:grid-cols-2 text-xs">
              <label className="space-y-1">
                <span className="text-[var(--text-secondary)]">Pending call alert threshold (minutes)</span>
                <input
                  type="number"
                  value={s.pendingCallAlertMinutes}
                  onChange={(e) => settingsService.updateSettings({ pendingCallAlertMinutes: Number(e.target.value) || 30 })}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-num"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-secondary)]">Advance payment gate (%)</span>
                <input
                  type="number"
                  value={s.advanceGatePercent}
                  onChange={(e) => settingsService.updateSettings({ advanceGatePercent: Math.max(1, Math.min(100, Number(e.target.value) || 20)) })}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-num"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-secondary)]">Default quote follow-up (days)</span>
                <input
                  type="number"
                  value={s.quoteFollowUpDefaultDays}
                  onChange={(e) => settingsService.updateSettings({ quoteFollowUpDefaultDays: Number(e.target.value) || 2 })}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-num"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-secondary)]">No answer 1st retry (+hours in 10–19 IST)</span>
                <input
                  type="number"
                  value={s.noAnswerRetryHoursFirst}
                  onChange={(e) => settingsService.updateSettings({ noAnswerRetryHoursFirst: Number(e.target.value) || 2 })}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-num"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-secondary)]">Quiet hours start (IST)</span>
                <input
                  type="time"
                  value={s.quietHoursStart}
                  onChange={(e) => settingsService.updateSettings({ quietHoursStart: e.target.value })}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-num"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-secondary)]">Quiet hours end (IST)</span>
                <input
                  type="time"
                  value={s.quietHoursEnd}
                  onChange={(e) => settingsService.updateSettings({ quietHoursEnd: e.target.value })}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-num"
                />
              </label>
            </div>
          </div>

          {/* Storage Meter */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
            <h2 className="text-sm font-semibold">Local file storage meter (IndexedDB)</h2>
            {storage && (
              <>
                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div className="rounded-lg bg-[var(--bg-subtle)] p-3">
                    <div className="text-[var(--text-muted)]">Stored size</div>
                    <div className="mt-1 font-mono-num text-base font-bold">{formatBytes(storage.storedBytes)}</div>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-subtle)] p-3">
                    <div className="text-[var(--text-muted)]">Total files</div>
                    <div className="mt-1 font-mono-num text-base font-bold">{storage.totalFiles}</div>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-subtle)] p-3">
                    <div className="text-[var(--text-muted)]">Saved by compression</div>
                    <div className="mt-1 font-mono-num text-base font-bold text-emerald-700 dark:text-emerald-400">
                      {formatBytes(storage.savedBytes)} ({storage.savedPercent}%)
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  PDFs are stored unmodified in the browser. Server-side PDF optimization will be added with the backend.
                </p>
              </>
            )}
          </div>

          {/* Notification Setup & Prototype Event Simulator */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Notifications &amp; Prototype Event Simulator</h2>
              <span className="text-xs text-[var(--text-muted)]">Status: {currentUser?.notificationPermission}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  if (!currentUser) return;
                  const res = await notificationsService.requestBrowserPermissionAndSync(currentUser.id);
                  pushToast(`Browser notification permission: ${res}`, 'info');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--brand)] px-3 py-2 text-xs font-semibold text-white"
              >
                <Bell className="h-3.5 w-3.5" /> Enable browser alerts
              </button>
              <button
                type="button"
                onClick={() => currentUser && notificationsService.sendTestNotification(currentUser.id)}
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium hover:bg-[var(--bg-hover)]"
              >
                Send test notification
              </button>
            </div>
            <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[var(--text-muted)]">Prototype simulate:</span>
              <button
                type="button"
                onClick={() => currentUser && notificationsService.simulateEvent('new_lead', currentUser.id)}
                className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 hover:bg-[var(--bg-hover)]"
              >
                New lead
              </button>
              <button
                type="button"
                onClick={() => currentUser && notificationsService.simulateEvent('due_followup', currentUser.id)}
                className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 hover:bg-[var(--bg-hover)]"
              >
                Due follow-up
              </button>
              <button
                type="button"
                onClick={() => currentUser && notificationsService.simulateEvent('quote_uploaded', currentUser.id)}
                className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 hover:bg-[var(--bg-hover)]"
              >
                Quote upload
              </button>
            </div>
          </div>

          {/* Reset Demo Data */}
          <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50/40 p-4 dark:border-red-900/50 dark:bg-red-950/20">
            <div className="text-xs">
              <div className="font-semibold text-red-800 dark:text-red-300">Reset demo data</div>
              <div className="text-red-700/80 dark:text-red-300/80">Restores the 40 seeded Hyderabad leads, quotations, projects, and clears IndexedDB uploads.</div>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-red-950 dark:text-red-300"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset data
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
