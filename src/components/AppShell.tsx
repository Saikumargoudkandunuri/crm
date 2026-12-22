import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Clock,
  Home,
  Moon,
  MoreHorizontal,
  PhoneCall,
  Plus,
  Search,
  Settings,
  Sun,
  Users,
} from 'lucide-react';
import { useCRMStore } from '../store/useCRMStore';
import { notificationsService } from '../services/notificationsService';
import { settingsService } from '../services/settingsService';
import { formatIST, relativeMinutesLabel } from '../utils/format';
import { canEditLeadsAndLogCalls, canViewReports, leadNeedsNextStep } from '../utils/rules';
import { Avatar } from './ui/Avatar';
import { PWAInstallButton } from './ui/PWAInstallButton';

interface AppShellProps {
  children: React.ReactNode;
  onNewLead: () => void;
}

export const AppShell: React.FC<AppShellProps> = ({ children, onNewLead }) => {
  const {
    db,
    currentUser,
    pendingCallForUser,
    openOutcomeModal,
    setCommandPaletteOpen,
    switchUser,
    notificationBannerDismissedSession,
    dismissNotificationBanner,
    pushToast,
  } = useCRMStore();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);
  const roleRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();

  // Close popovers on outside click
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) setBellOpen(false);
      if (roleRef.current && !roleRef.current.contains(e.target as Node)) setRoleMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  // Run reminder sweep every 30 seconds while app is open
  useEffect(() => {
    notificationsService.runReminderSweep().catch(() => {});
    const timer = window.setInterval(() => {
      notificationsService.runReminderSweep().catch(() => {});
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  // Visibility & focus listeners: return from mobile/desktop dialer -> show blocking Outcome sheet
  useEffect(() => {
    const triggerIfPending = () => {
      const state = useCRMStore.getState();
      if (state.pendingCallForUser && !state.outcomeModalOpen) {
        state.openOutcomeModal(state.pendingCallForUser.leadId);
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') triggerIfPending();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', triggerIfPending);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', triggerIfPending);
    };
  }, []);

  // Keyboard shortcuts: / search, N new lead
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '/') {
        e.preventDefault();
        setCommandPaletteOpen(true);
      } else if (e.key.toLowerCase() === 'n' && currentUser && canEditLeadsAndLogCalls(currentUser.role)) {
        e.preventDefault();
        onNewLead();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setCommandPaletteOpen, onNewLead, currentUser]);

  const userNotifications = useMemo(() => {
    if (!currentUser) return [];
    return db.notifications
      .filter((n) => n.userId === currentUser.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 20);
  }, [db.notifications, currentUser]);

  const unreadCount = useMemo(
    () => userNotifications.filter((n) => !n.read).length,
    [userNotifications]
  );

  const needsNextStepCount = useMemo(
    () => db.leads.filter((l) => leadNeedsNextStep(l, db.followUps)).length,
    [db.leads, db.followUps]
  );

  const pendingLead = pendingCallForUser
    ? db.leads.find((l) => l.id === pendingCallForUser.leadId)
    : undefined;

  const activeUsers = useMemo(
    () => db.users.filter((u) => u.status === 'active'),
    [db.users]
  );

  const toggleTheme = () => {
    const next = db.settings.theme === 'dark' ? 'light' : 'dark';
    settingsService.updateSettings({ theme: next });
  };

  const navItems = [
    { to: '/', label: 'Home', icon: Home, exact: true },
    { to: '/leads', label: 'Leads', icon: Users, badge: needsNextStepCount > 0 ? needsNextStepCount : undefined },
    { to: '/followups', label: 'Follow-ups', icon: Clock },
    { to: '/projects', label: 'Projects', icon: Briefcase },
    ...(currentUser && canViewReports(currentUser.role)
      ? [{ to: '/reports', label: 'Reports', icon: BarChart3 }]
      : []),
    { to: '/team', label: 'Team', icon: Users },
    { to: '/settings', label: 'Settings', icon: Settings },
  ];

  const handleEnableNotifications = async () => {
    if (!currentUser) return;
    const res = await notificationsService.requestBrowserPermissionAndSync(currentUser.id);
    if (res === 'granted') {
      pushToast('Browser notifications enabled.', 'success');
    } else if (res === 'denied') {
      pushToast('Browser notifications blocked. You can re-enable them in browser site settings.', 'warning');
    }
  };

  const showDeniedBanner =
    currentUser?.notificationPermission === 'denied' && !notificationBannerDismissedSession;

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Collapsible Left Sidebar */}
      <aside
        className={`no-print hidden md:flex shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-all duration-150 ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[228px]'
        }`}
      >
        <div className="flex h-14 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5">
          {!sidebarCollapsed ? (
            <Link to="/" className="flex items-center gap-2 min-w-0">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--brand)] text-xs font-bold text-white">
                M
              </span>
              <span className="truncate text-[14px] font-semibold tracking-tight text-[var(--text-primary)]">
                Metal &amp; More
              </span>
            </Link>
          ) : (
            <Link to="/" className="mx-auto inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--brand)] text-xs font-bold text-white">
              M
            </Link>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={`hidden h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] md:inline-flex ${
              sidebarCollapsed ? 'hidden' : ''
            }`}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-2.5" aria-label="Primary navigation">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.exact}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[var(--brand-soft)] text-[var(--brand-text)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`
              }
              title={sidebarCollapsed ? item.label : undefined}
            >
              <item.icon className="h-4 w-4 shrink-0" />
              {!sidebarCollapsed && <span className="flex-1 truncate">{item.label}</span>}
              {!sidebarCollapsed && item.badge !== undefined && (
                <span className="font-mono-num text-[11px] font-semibold text-red-600 dark:text-red-400">
                  {item.badge}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-[var(--border-subtle)] p-2.5 space-y-1.5">
          {sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="Expand sidebar"
              className="flex w-full items-center justify-center rounded-lg py-2 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          )}
          {!sidebarCollapsed && (
            <div className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-2 text-[11px] leading-snug text-[var(--text-muted)]">
              <div className="font-semibold text-[var(--text-secondary)]">Prototype workspace</div>
              <div>Local browser storage · Hyderabad</div>
            </div>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="no-print flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 md:px-5">
          <div className="flex min-w-0 items-center gap-2">
            {/* Mobile Brand Mark */}
            <Link to="/" className="flex items-center gap-2 md:hidden shrink-0">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--brand)] text-xs font-bold text-white">
                M
              </span>
              <span className="text-sm font-semibold tracking-tight whitespace-nowrap">
                Metal &amp; More
              </span>
            </Link>

            {/* Desktop Global Search Trigger */}
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="hidden h-9 w-64 items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-muted)] hover:border-[var(--border-strong)] md:flex lg:w-80 transition-colors"
            >
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span className="flex-1 truncate text-left">Search leads, quotes, projects...</span>
              <kbd className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px]">
                ⌘K
              </kbd>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 md:gap-2.5">
            <div className="hidden lg:block">
              <PWAInstallButton compact />
            </div>

            {currentUser && canEditLeadsAndLogCalls(currentUser.role) && (
              <button
                type="button"
                onClick={onNewLead}
                className="hidden h-9 items-center gap-1.5 rounded-lg bg-[var(--brand)] px-3 text-xs font-medium text-white hover:bg-[var(--brand-hover)] transition-colors whitespace-nowrap shrink-0 md:inline-flex"
              >
                <Plus className="h-3.5 w-3.5" />
                New lead
              </button>
            )}

            {/* Mobile Search icon */}
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              aria-label="Search"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] md:hidden"
            >
              <Search className="h-4 w-4" />
            </button>

            {/* Theme toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${db.settings.theme === 'dark' ? 'light' : 'dark'} theme`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              {db.settings.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Notification Bell */}
            <div className="relative" ref={bellRef}>
              <button
                type="button"
                onClick={() => setBellOpen((o) => !o)}
                aria-label={`Notifications (${unreadCount} unread)`}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="font-mono-num absolute -top-0.5 -right-0.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-4 text-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)] z-50">
                  <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3.5 py-2.5">
                    <span className="text-xs font-semibold">Inbox</span>
                    {unreadCount > 0 && currentUser && (
                      <button
                        type="button"
                        onClick={() => notificationsService.markAllRead(currentUser.id)}
                        className="text-[11px] font-medium text-[var(--brand-text)] hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-[var(--border-subtle)]">
                    {userNotifications.length === 0 ? (
                      <div className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                        You are all caught up.
                      </div>
                    ) : (
                      userNotifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={async () => {
                            await notificationsService.markRead(n.id);
                            setBellOpen(false);
                            if (n.projectId) navigate(`/projects/${n.projectId}`);
                            else if (n.leadId) navigate(`/leads/${n.leadId}`);
                          }}
                          className={`flex w-full flex-col gap-0.5 px-3.5 py-2.5 text-left hover:bg-[var(--bg-hover)] ${
                            !n.read ? 'bg-[var(--brand-soft)]/40' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                              {n.title}
                            </span>
                            <span className="shrink-0 text-[10px] text-[var(--text-muted)] tabular-nums">
                              {relativeMinutesLabel(n.createdAt)}
                            </span>
                          </div>
                          <span className="text-[12px] text-[var(--text-secondary)] leading-snug">
                            {n.body}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                  <div className="border-t border-[var(--border-subtle)] px-3.5 py-2 text-[11px] flex items-center justify-between">
                    <span className="text-[var(--text-muted)]">
                      Browser alerts: {currentUser?.notificationPermission || 'default'}
                    </span>
                    {currentUser?.notificationPermission !== 'granted' && (
                      <button
                        type="button"
                        onClick={handleEnableNotifications}
                        className="font-medium text-[var(--brand-text)] hover:underline"
                      >
                        Enable
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Prototype Role Switcher */}
            <div className="relative" ref={roleRef}>
              <button
                type="button"
                onClick={() => setRoleMenuOpen((o) => !o)}
                className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-left hover:bg-[var(--bg-hover)] transition-colors"
                aria-label="Prototype role switcher"
              >
                {currentUser && (
                  <Avatar name={currentUser.fullName} color={currentUser.avatarColor} size="xs" />
                )}
                <div className="hidden text-left leading-tight lg:block">
                  <div className="text-[10px] font-medium text-[var(--text-muted)]">
                    Prototype: view as
                  </div>
                  <div className="text-xs font-semibold text-[var(--text-primary)] whitespace-nowrap">
                    {currentUser?.role}
                  </div>
                </div>
              </button>

              {roleMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)] z-50">
                  <div className="border-b border-[var(--border-subtle)] px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                      Prototype: view as
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Switches permissions, queues &amp; dashboards immediately.
                    </div>
                  </div>
                  <div className="max-h-80 overflow-y-auto p-1.5 space-y-0.5">
                    {activeUsers.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => {
                          switchUser(u.id);
                          setRoleMenuOpen(false);
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                          currentUser?.id === u.id
                            ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] font-semibold'
                            : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                        }`}
                      >
                        <Avatar name={u.fullName} color={u.avatarColor} size="xs" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium">{u.fullName}</div>
                          <div className="truncate text-[11px] text-[var(--text-muted)]">
                            {u.role} · {u.team}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Global Pending Call Outcome Blocking Banner */}
        {pendingCallForUser && pendingLead && (
          <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-red-300 bg-red-50 px-3.5 py-2 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/60 dark:text-red-100">
            <div className="flex items-center gap-2 min-w-0">
              <PhoneCall className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <span className="font-medium truncate">
                Call outcome pending for <strong>{pendingLead.customerName}</strong> (started {formatIST(pendingCallForUser.startedAt)}) — next call &amp; lead closing locked.
              </span>
            </div>
            <button
              type="button"
              onClick={() => openOutcomeModal(pendingLead.id)}
              className="shrink-0 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors"
            >
              Log call outcome
            </button>
          </div>
        )}

        {/* Notification Permission Denied Banner (at most once per session) */}
        {showDeniedBanner && (
          <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/50 dark:text-amber-100">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                Browser notifications are blocked for your account. Your in-app inbox still works — to re-enable, click the lock icon next to the URL and allow Notifications.
              </span>
            </div>
            <button
              type="button"
              onClick={dismissNotificationBanner}
              className="shrink-0 font-semibold underline hover:no-underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden pb-20 md:pb-0">
          {children}
        </main>
      </div>

      {/* Mobile Floating "+" New Lead Button */}
      {currentUser && canEditLeadsAndLogCalls(currentUser.role) && !location.pathname.startsWith('/leads/') && (
        <button
          type="button"
          onClick={onNewLead}
          aria-label="New lead"
          className="no-print fixed right-4 bottom-[74px] z-40 inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--brand)] text-white shadow-lg active:scale-95 transition-transform md:hidden"
        >
          <Plus className="h-5 w-5" />
        </button>
      )}

      {/* Mobile Bottom Tab Bar */}
      <nav
        className="no-print fixed right-0 bottom-0 left-0 z-40 grid h-16 grid-cols-5 items-center border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md pb-safe md:hidden"
        aria-label="Mobile navigation"
      >
        {[
          { to: '/', label: 'Home', icon: Home, exact: true },
          { to: '/leads', label: 'Leads', icon: Users },
          { to: '/followups', label: 'Follow-ups', icon: Clock },
          { to: '/projects', label: 'Projects', icon: Briefcase },
        ].map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.exact}
            className={({ isActive }) =>
              `flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                isActive ? 'text-[var(--brand-text)]' : 'text-[var(--text-muted)]'
              }`
            }
          >
            <item.icon className="h-5 w-5" />
            <span>{item.label}</span>
          </NavLink>
        ))}
        <button
          type="button"
          onClick={() => setMoreOpen((m) => !m)}
          className="flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-[var(--text-muted)]"
        >
          <MoreHorizontal className="h-5 w-5" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-slate-950/50 md:hidden"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 pb-safe space-y-2 animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-[var(--border-strong)]" />
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                navigate('/reports');
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium hover:bg-[var(--bg-hover)]"
            >
              <BarChart3 className="h-4 w-4 text-[var(--text-muted)]" /> Reports &amp; Dashboards
            </button>
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                navigate('/team');
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium hover:bg-[var(--bg-hover)]"
            >
              <Users className="h-4 w-4 text-[var(--text-muted)]" /> Team &amp; Invites
            </button>
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                navigate('/settings');
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium hover:bg-[var(--bg-hover)]"
            >
              <Settings className="h-4 w-4 text-[var(--text-muted)]" /> Settings &amp; Demo Checks
            </button>
            <div className="pt-2 border-t border-[var(--border-subtle)]">
              <div className="px-3 pb-1 text-[11px] font-medium text-[var(--text-muted)]">
                Prototype: view as
              </div>
              <div className="flex flex-wrap gap-1.5 px-2">
                {activeUsers.slice(0, 7).map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      switchUser(u.id);
                      setMoreOpen(false);
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                      currentUser?.id === u.id
                        ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-text)] font-semibold'
                        : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {u.role}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
