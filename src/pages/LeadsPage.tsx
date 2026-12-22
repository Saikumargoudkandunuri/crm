import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Camera,
  Columns,
  LayoutList,
  Map,
  Phone,
  Search,
  Table as TableIcon,
} from 'lucide-react';
import { LeadSource, LeadStage } from '../types/domain';
import { useCRMStore } from '../store/useCRMStore';
import { leadsService } from '../services/leadsService';
import { settingsService } from '../services/settingsService';
import { formatINRFromPaise, formatIST } from '../utils/format';
import {
  CLOSED_STAGES,
  leadNeedsNextStep,
  OPEN_STAGES,
} from '../utils/rules';
import { Avatar } from '../components/ui/Avatar';
import { LeadDetailPanel } from '../components/leads/LeadDetailPanel';

type ViewMode = 'split' | 'table' | 'kanban';

export const LeadsPage: React.FC = () => {
  const { db, currentUser, openOutcomeModal, pushToast } = useCRMStore();
  const { leadId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<LeadStage | 'ALL'>(
    (searchParams.get('stage') as LeadStage) || 'ALL'
  );
  const [ownerFilter, setOwnerFilter] = useState<string>('ALL');
  const [sourceFilter, setSourceFilter] = useState<LeadSource | 'ALL'>('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkOwnerId, setBulkOwnerId] = useState('');
  const [sortBy, setSortBy] = useState<'updated' | 'budget' | 'name'>('updated');
  const [dragLeadId, setDragLeadId] = useState<string | null>(null);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.leads
      .filter((l) => {
        if (stageFilter !== 'ALL' && l.stage !== stageFilter) return false;
        if (ownerFilter === 'UNASSIGNED' && l.ownerId) return false;
        if (ownerFilter !== 'ALL' && ownerFilter !== 'UNASSIGNED' && l.ownerId !== ownerFilter) return false;
        if (sourceFilter !== 'ALL' && l.source !== sourceFilter) return false;
        if (q) {
          return (
            l.customerName.toLowerCase().includes(q) ||
            l.code.toLowerCase().includes(q) ||
            l.locality.toLowerCase().includes(q) ||
            l.phone.includes(q) ||
            l.requirement.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'budget') return b.estimatedBudgetPaise - a.estimatedBudgetPaise;
        if (sortBy === 'name') return a.customerName.localeCompare(b.customerName);
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [db.leads, search, stageFilter, ownerFilter, sourceFilter, sortBy]);

  const activeLeadId = leadId || filteredLeads[0]?.id || db.leads[0]?.id || '';

  // Keyboard shortcuts J / K move selection, L log a call
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === 'j' || e.key.toLowerCase() === 'k') {
        const idx = filteredLeads.findIndex((l) => l.id === activeLeadId);
        if (idx === -1) return;
        const nextIdx =
          e.key.toLowerCase() === 'j'
            ? Math.min(filteredLeads.length - 1, idx + 1)
            : Math.max(0, idx - 1);
        navigate(`/leads/${filteredLeads[nextIdx].id}`);
      } else if (e.key.toLowerCase() === 'l' && activeLeadId && currentUser) {
        e.preventDefault();
        leadsService
          .startCall(activeLeadId, currentUser, 'crm_tap')
          .then(() => openOutcomeModal(activeLeadId))
          .catch((err: any) => {
            pushToast(err.message, 'error');
            if (err.code === 'CALL_OUTCOME_PENDING' && err.meta?.pendingLeadId) {
              openOutcomeModal(err.meta.pendingLeadId);
            }
          });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [filteredLeads, activeLeadId, navigate, currentUser, openOutcomeModal, pushToast]);

  const activeUsers = db.users.filter((u) => u.status === 'active');

  const handleBulkAssign = async () => {
    if (!currentUser || selectedIds.length === 0) return;
    await leadsService.bulkAssignLeads(selectedIds, bulkOwnerId || null, currentUser);
    pushToast(`Assigned ${selectedIds.length} lead(s).`, 'success');
    setSelectedIds([]);
  };

  const handleDropStage = async (targetStage: LeadStage) => {
    if (!dragLeadId || !currentUser) return;
    const dragged = db.leads.find((l) => l.id === dragLeadId);
    setDragLeadId(null);
    if (!dragged || dragged.stage === targetStage) return;
    try {
      await leadsService.changeLeadStage(dragged.id, targetStage, currentUser, { expectedVersion: dragged.version });
      pushToast(`Moved ${dragged.customerName} to ${targetStage}.`, 'success');
    } catch (err: any) {
      pushToast(err.message, 'error');
      navigate(`/leads/${dragged.id}`);
    }
  };

  // On mobile, if a specific leadId route is open, show full-screen LeadDetailPanel
  if (leadId) {
    return (
      <div className="h-full md:flex">
        <div className="hidden md:flex md:w-[320px] lg:w-[360px] shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="border-b border-[var(--border-subtle)] p-2.5 space-y-2">
            <div className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5">
              <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter leads..."
                className="w-full bg-transparent text-xs focus:outline-none"
              />
            </div>
            <div className="flex gap-1 overflow-x-auto pb-0.5">
              {(['ALL', ...OPEN_STAGES] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStageFilter(st)}
                  className={`whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium ${
                    stageFilter === st
                      ? 'bg-[var(--brand-soft)] text-[var(--brand-text)]'
                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {st === 'ALL' ? 'All' : st === 'Quote or Visit in progress' ? 'Quote/Visit' : st}
                </button>
              ))}
            </div>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
            {filteredLeads.map((l) => {
              const isSelected = l.id === activeLeadId;
              const owner = db.users.find((u) => u.id === l.ownerId);
              const needsNext = leadNeedsNextStep(l, db.followUps);
              const planCount = db.files.filter((f) => f.leadId === l.id && f.type === 'House plan / floor plan').length;
              const photoCount = db.files.filter((f) => f.leadId === l.id && f.type === 'Site visit photo').length;
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => navigate(`/leads/${l.id}`)}
                  className={`block w-full px-3.5 py-3 text-left transition-colors ${
                    isSelected ? 'bg-[var(--bg-selected)]' : 'hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                      {l.customerName}
                    </span>
                    <span className="shrink-0 font-mono-num text-[11px] text-[var(--text-muted)]">
                      {formatINRFromPaise(l.estimatedBudgetPaise)}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                    {l.locality} · {l.stage}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {owner ? <Avatar name={owner.fullName} color={owner.avatarColor} size="xs" /> : null}
                      <span className="truncate text-[var(--text-secondary)]">
                        {needsNext ? <span className="font-semibold text-red-600 dark:text-red-400">Needs next step</span> : owner ? owner.fullName.split(' ')[0] : 'New pool'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-emerald-700 dark:text-emerald-400">
                      {planCount > 0 && <span className="inline-flex items-center gap-0.5"><Map className="h-3 w-3" />{planCount}</span>}
                      {photoCount > 0 && <span className="inline-flex items-center gap-0.5"><Camera className="h-3 w-3" />{photoCount}</span>}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
        <div className="h-full min-w-0 flex-1">
          <LeadDetailPanel leadId={leadId} showBackButton />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="flex h-9 w-full sm:w-56 items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5">
            <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, area..."
              className="w-full bg-transparent text-xs focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by stage"
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value as LeadStage | 'ALL')}
            className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs"
          >
            <option value="ALL">All stages ({db.leads.length})</option>
            {[...OPEN_STAGES, ...CLOSED_STAGES].map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>

          <select
            aria-label="Filter by owner"
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            className="hidden sm:block h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs"
          >
            <option value="ALL">All owners</option>
            <option value="UNASSIGNED">Unassigned / Pool</option>
            {activeUsers.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
          </select>

          <select
            aria-label="Filter by source"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as LeadSource | 'ALL')}
            className="hidden lg:block h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs"
          >
            <option value="ALL">All sources</option>
            {['Website popup', 'Estimator', 'Ninja Form', 'Instagram', 'Referral', 'Walk-in'].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        {/* Desktop View Mode Switcher */}
        <div className="hidden md:flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] p-1">
          {[
            { id: 'split' as const, label: 'Split', icon: LayoutList },
            { id: 'table' as const, label: 'Table', icon: TableIcon },
            { id: 'kanban' as const, label: 'Board', icon: Columns },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setViewMode(m.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                viewMode === m.id
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <m.icon className="h-3.5 w-3.5" />
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Saved Views Strip */}
      <div className="hidden md:flex items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-1.5 text-[11px]">
        <span className="text-[var(--text-muted)]">Saved views:</span>
        {db.savedViews.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => {
              setStageFilter(v.stageFilter);
              setOwnerFilter(v.ownerFilter);
              setSourceFilter(v.sourceFilter);
            }}
            className="rounded-md px-2 py-0.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            {v.name}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            settingsService.addSavedView({
              name: `${stageFilter === 'ALL' ? 'Filtered' : stageFilter} (${filteredLeads.length})`,
              stageFilter,
              ownerFilter,
              sourceFilter,
            });
            pushToast('Saved current filter view.', 'success');
          }}
          className="ml-auto font-medium text-[var(--brand-text)] hover:underline"
        >
          + Save view
        </button>
      </div>

      {/* Bulk actions bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--brand-soft)] px-4 py-2 text-xs">
          <span className="font-semibold text-[var(--brand-text)]">{selectedIds.length} selected</span>
          <select
            value={bulkOwnerId}
            onChange={(e) => setBulkOwnerId(e.target.value)}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
          >
            <option value="">Manager Pool</option>
            {activeUsers.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
          </select>
          <button
            type="button"
            onClick={handleBulkAssign}
            className="rounded-md bg-[var(--brand)] px-2.5 py-1 font-semibold text-white"
          >
            Assign
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds([])}
            className="ml-auto text-[var(--text-secondary)] hover:underline"
          >
            Clear
          </button>
        </div>
      )}

      {/* BODY */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {/* MOBILE CARD LIST (zero horizontal scroll!) */}
        <div className="h-full overflow-y-auto divide-y divide-[var(--border-subtle)] md:hidden">
          {filteredLeads.map((l) => {
            const owner = db.users.find((u) => u.id === l.ownerId);
            const needsNext = leadNeedsNextStep(l, db.followUps);
            const nextFu = db.followUps.find((f) => f.leadId === l.id && f.status === 'open');
            const planCount = db.files.filter((f) => f.leadId === l.id && f.type === 'House plan / floor plan').length;
            const photoCount = db.files.filter((f) => f.leadId === l.id && f.type === 'Site visit photo').length;
            return (
              <div key={l.id} className="bg-[var(--bg-surface)] p-3.5 space-y-2">
                <button
                  type="button"
                  onClick={() => navigate(`/leads/${l.id}`)}
                  className="flex w-full items-start gap-3 text-left"
                >
                  <Avatar name={l.customerName} color="#312e81" size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {l.customerName}
                      </span>
                      <span className="shrink-0 text-[11px] font-medium text-[var(--text-muted)]">
                        {l.stage === 'Quote or Visit in progress' ? 'Quote/Visit' : l.stage}
                      </span>
                    </div>
                    <p className="truncate text-xs text-[var(--text-secondary)]">{l.requirement}</p>
                    <p className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                      {l.locality} · {owner ? owner.fullName.split(' ')[0] : 'New pool'}
                      {nextFu ? ` · Next ${formatIST(nextFu.dueAt)}` : ''}
                    </p>
                  </div>
                </button>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2 text-[11px]">
                    {needsNext && <span className="font-semibold text-red-600 dark:text-red-400">Needs next step</span>}
                    {planCount > 0 && <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400"><Map className="h-3.5 w-3.5" />{planCount}</span>}
                    {photoCount > 0 && <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400"><Camera className="h-3.5 w-3.5" />{photoCount}</span>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => navigate(`/leads/${l.id}`)}
                      className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!currentUser) return;
                        try {
                          await leadsService.startCall(l.id, currentUser, 'crm_tap');
                          openOutcomeModal(l.id);
                        } catch (err: any) {
                          pushToast(err.message, 'error');
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--brand)] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Phone className="h-3.5 w-3.5" /> Call
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* DESKTOP SPLIT VIEW (3-pane feel: queue/filters, list, detail) */}
        {viewMode === 'split' && (
          <div className="hidden h-full md:flex">
            <div className="w-[330px] lg:w-[370px] shrink-0 overflow-y-auto border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
              {filteredLeads.map((l) => {
                const isSelected = l.id === activeLeadId;
                const owner = db.users.find((u) => u.id === l.ownerId);
                const needsNext = leadNeedsNextStep(l, db.followUps);
                const planCount = db.files.filter((f) => f.leadId === l.id && f.type === 'House plan / floor plan').length;
                const photoCount = db.files.filter((f) => f.leadId === l.id && f.type === 'Site visit photo').length;
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => navigate(`/leads/${l.id}`)}
                    className={`block w-full px-4 py-3 text-left transition-colors ${
                      isSelected ? 'bg-[var(--bg-selected)]' : 'hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                        {l.customerName}
                      </span>
                      <span className="shrink-0 font-mono-num text-[11px] font-medium text-[var(--text-secondary)]">
                        {formatINRFromPaise(l.estimatedBudgetPaise)}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                      {l.code} · {l.locality} · {l.stage}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate">
                        {needsNext ? (
                          <span className="font-semibold text-red-600 dark:text-red-400">Needs next step</span>
                        ) : (
                          <span className="text-[var(--text-secondary)]">{owner ? owner.fullName : 'Shared New pool'}</span>
                        )}
                      </span>
                      <div className="flex items-center gap-2 shrink-0 text-emerald-700 dark:text-emerald-400">
                        {planCount > 0 && <span className="inline-flex items-center gap-0.5"><Map className="h-3 w-3" />{planCount}</span>}
                        {photoCount > 0 && <span className="inline-flex items-center gap-0.5"><Camera className="h-3 w-3" />{photoCount}</span>}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="min-w-0 flex-1 overflow-hidden">
              {activeLeadId && <LeadDetailPanel leadId={activeLeadId} />}
            </div>
          </div>
        )}

        {/* DESKTOP SORTABLE TABLE VIEW */}
        {viewMode === 'table' && (
          <div className="hidden h-full overflow-auto md:block p-4">
            <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 text-[11px] font-semibold text-[var(--text-secondary)]">
                  <tr>
                    <th className="w-9 px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label="Select all"
                        checked={selectedIds.length === filteredLeads.length && filteredLeads.length > 0}
                        onChange={(e) => setSelectedIds(e.target.checked ? filteredLeads.map((l) => l.id) : [])}
                      />
                    </th>
                    <th className="cursor-pointer px-3 py-2.5" onClick={() => setSortBy('name')}>Customer</th>
                    <th className="px-3 py-2.5">Locality</th>
                    <th className="px-3 py-2.5">Stage</th>
                    <th className="px-3 py-2.5">Source</th>
                    <th className="px-3 py-2.5">Owner</th>
                    <th className="cursor-pointer px-3 py-2.5 text-right" onClick={() => setSortBy('budget')}>Est. Budget</th>
                    <th className="cursor-pointer px-3 py-2.5 text-right" onClick={() => setSortBy('updated')}>Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredLeads.map((l) => {
                    const owner = db.users.find((u) => u.id === l.ownerId);
                    const needsNext = leadNeedsNextStep(l, db.followUps);
                    return (
                      <tr key={l.id} className="hover:bg-[var(--bg-hover)]">
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            aria-label={`Select ${l.customerName}`}
                            checked={selectedIds.includes(l.id)}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked ? [...prev, l.id] : prev.filter((id) => id !== l.id)
                              )
                            }
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => navigate(`/leads/${l.id}`)}
                            className="font-semibold text-[var(--text-primary)] hover:text-[var(--brand-text)] hover:underline"
                          >
                            {l.customerName}
                          </button>
                          <span className="ml-2 font-mono-num text-[11px] text-[var(--text-muted)]">{l.code}</span>
                          {needsNext && (
                            <span className="ml-2 text-[11px] font-semibold text-red-600 dark:text-red-400">
                              Needs next step
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-[var(--text-secondary)]">{l.locality}</td>
                        <td className="px-3 py-2.5 text-[var(--text-secondary)]">{l.stage}</td>
                        <td className="px-3 py-2.5 text-[var(--text-muted)]">{l.source}</td>
                        <td className="px-3 py-2.5 text-[var(--text-secondary)]">{owner?.fullName || 'New pool'}</td>
                        <td className="px-3 py-2.5 text-right font-mono-num">{formatINRFromPaise(l.estimatedBudgetPaise)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-[var(--text-muted)]">{formatIST(l.updatedAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* DESKTOP KANBAN BOARD (drag-and-drop enforces Rule 1) */}
        {viewMode === 'kanban' && (
          <div className="hidden h-full gap-3 overflow-x-auto p-4 md:flex">
            {[...OPEN_STAGES, 'Won', 'Lost'].map((stage) => {
              const colLeads = filteredLeads.filter((l) => l.stage === stage);
              return (
                <div
                  key={stage}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropStage(stage as LeadStage)}
                  className="flex w-72 shrink-0 flex-col rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60"
                >
                  <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2.5 text-xs font-semibold">
                    <span>{stage}</span>
                    <span className="font-mono-num text-[var(--text-muted)]">{colLeads.length}</span>
                  </div>
                  <div className="flex-1 space-y-2 overflow-y-auto p-2">
                    {colLeads.map((l) => {
                      const needsNext = leadNeedsNextStep(l, db.followUps);
                      return (
                        <div
                          key={l.id}
                          draggable
                          onDragStart={() => setDragLeadId(l.id)}
                          onClick={() => navigate(`/leads/${l.id}`)}
                          className="cursor-grab rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs hover:border-[var(--border-strong)] active:cursor-grabbing"
                        >
                          <div className="font-semibold text-[var(--text-primary)]">{l.customerName}</div>
                          <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                            {l.locality} · {l.propertyType}
                          </div>
                          <div className="mt-1.5 flex items-center justify-between">
                            <span className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                              {formatINRFromPaise(l.estimatedBudgetPaise)}
                            </span>
                            {needsNext && <span className="text-[10px] font-semibold text-red-600 dark:text-red-400">Needs step</span>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
