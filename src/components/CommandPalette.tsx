import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Briefcase,
  CheckCircle2,
  Home,
  PhoneCall,
  Plus,
  Search,
  Settings,
  Users,
} from 'lucide-react';
import { useCRMStore } from '../store/useCRMStore';

interface CommandPaletteProps {
  onNewLead: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ onNewLead }) => {
  const { db, commandPaletteOpen, setCommandPaletteOpen } = useCRMStore();
  const [query, setQuery] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(!commandPaletteOpen);
      } else if (e.key === 'Escape' && commandPaletteOpen) {
        setCommandPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandPaletteOpen, setCommandPaletteOpen]);

  useEffect(() => {
    if (!commandPaletteOpen) setQuery('');
  }, [commandPaletteOpen]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const leads = db.leads
      .filter(
        (l) =>
          !q ||
          l.customerName.toLowerCase().includes(q) ||
          l.code.toLowerCase().includes(q) ||
          l.locality.toLowerCase().includes(q) ||
          l.phone.includes(q)
      )
      .slice(0, 6);
    const projects = db.projects
      .filter(
        (p) =>
          !q ||
          p.title.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.locality.toLowerCase().includes(q)
      )
      .slice(0, 4);
    return { leads, projects };
  }, [db.leads, db.projects, query]);

  if (!commandPaletteOpen) return null;

  const go = (path: string) => {
    setCommandPaletteOpen(false);
    navigate(path);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-slate-950/50 pt-[12vh] px-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) setCommandPaletteOpen(false);
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)] animate-slide-up">
        <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-4 py-3">
          <Search className="h-4 w-4 text-[var(--text-muted)]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search leads, phone, locality, projects, or jump..."
            className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <kbd className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
            ESC
          </kbd>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-3">
          <div>
            <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">
              Quick actions
            </div>
            <button
              type="button"
              onClick={() => {
                setCommandPaletteOpen(false);
                onNewLead();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-[var(--bg-hover)]"
            >
              <Plus className="h-4 w-4 text-[var(--brand-text)]" />
              <span>Create new lead</span>
            </button>
            <button
              type="button"
              onClick={() => go('/followups')}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-[var(--bg-hover)]"
            >
              <PhoneCall className="h-4 w-4 text-[var(--text-muted)]" />
              <span>Open follow-ups queue</span>
            </button>
            <button
              type="button"
              onClick={() => go('/settings?tab=checks')}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-[var(--bg-hover)]"
            >
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>Run demo acceptance checks</span>
            </button>
          </div>

          <div>
            <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">
              Pages
            </div>
            <div className="grid grid-cols-2 gap-1">
              {[
                { label: 'Home', to: '/', icon: Home },
                { label: 'Leads', to: '/leads', icon: Users },
                { label: 'Projects', to: '/projects', icon: Briefcase },
                { label: 'Reports', to: '/reports', icon: BarChart3 },
                { label: 'Team', to: '/team', icon: Users },
                { label: 'Settings', to: '/settings', icon: Settings },
              ].map((item) => (
                <button
                  key={item.to}
                  type="button"
                  onClick={() => go(item.to)}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <item.icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {results.leads.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">
                Leads
              </div>
              {results.leads.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => go(`/leads/${l.id}`)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bg-hover)]"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{l.customerName}</div>
                    <div className="truncate text-xs text-[var(--text-muted)]">
                      {l.code} · {l.locality} · {l.stage}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono-num text-[11px] text-[var(--text-muted)]">
                    {l.phone}
                  </span>
                </button>
              ))}
            </div>
          )}

          {results.projects.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">
                Projects
              </div>
              {results.projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => go(`/projects/${p.id}`)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bg-hover)]"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{p.title}</div>
                    <div className="truncate text-xs text-[var(--text-muted)]">
                      {p.code} · {p.stage}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
