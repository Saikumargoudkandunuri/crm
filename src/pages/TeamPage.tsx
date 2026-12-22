import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, LogOut, Plus, UserX } from 'lucide-react';
import { Role } from '../types/domain';
import { useCRMStore } from '../store/useCRMStore';
import { authService } from '../services/authService';
import { canAssignRole, canCreateAccounts } from '../utils/rules';
import { formatIST } from '../utils/format';
import { Avatar } from '../components/ui/Avatar';
import { Modal } from '../components/ui/Modal';

export const TeamPage: React.FC = () => {
  const { db, currentUser, pushToast } = useCRMStore();
  const [createOpen, setCreateOpen] = useState(false);
  const [inviteDialog, setInviteDialog] = useState<{ name: string; link: string } | null>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [email, setEmail] = useState('');
  const [team, setTeam] = useState('Sales');
  const [role, setRole] = useState<Role>(Role.Salesperson);
  const [error, setError] = useState('');

  const canManage = currentUser ? canCreateAccounts(currentUser.role) : false;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setError('');
    try {
      const res = await authService.createUser({ fullName, phone, email, team, role }, currentUser);
      setCreateOpen(false);
      setFullName('');
      setPhone('+91 ');
      setEmail('');
      setInviteDialog({ name: res.user.fullName, link: res.inviteLink });
      pushToast(`Invited ${res.user.fullName} (${res.user.role}).`, 'success');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDeactivate = async (userId: string, name: string) => {
    if (!currentUser) return;
    try {
      const res = await authService.deactivateUser(userId, currentUser);
      pushToast(
        `${name} deactivated. ${res.reassignedLeadIds.length} lead(s) moved to Manager Pool as Needs next step.`,
        'warning'
      );
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      {/* Prototype Auth Banner */}
      <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-100">
        <strong>PROTOTYPE ONLY:</strong> Authentication, invite tokens, and OTP code (<code className="font-mono">123456</code>) are simulated locally. Real Argon2id hashing and HttpOnly server sessions come with the backend.
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Team &amp; Access</h1>
          <p className="mt-0.5 text-sm text-[var(--text-muted)]">
            {db.users.length} accounts · Role hierarchy strictly enforced in authService.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/activate"
            className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium hover:bg-[var(--bg-hover)]"
          >
            Activate my account (phone)
          </Link>
          {canManage && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--brand)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--brand-hover)]"
            >
              <Plus className="h-3.5 w-3.5" /> Create user
            </button>
          )}
        </div>
      </div>

      {/* Staff Directory */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 text-[11px] font-semibold text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Mobile</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Browser Alerts</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {db.users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={u.fullName} color={u.avatarColor} size="sm" />
                      <div>
                        <div className="font-semibold text-[var(--text-primary)]">{u.fullName}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">{u.team}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 font-mono-num">{u.phone}</td>
                  <td className="px-4 py-2.5">{u.role}</td>
                  <td className="px-4 py-2.5 capitalize">
                    <span className={u.status === 'active' ? 'text-emerald-700 dark:text-emerald-400 font-medium' : u.status === 'pending' ? 'text-amber-700 dark:text-amber-400 font-medium' : 'text-[var(--text-muted)]'}>
                      {u.status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 capitalize">
                    <span className={u.notificationPermission === 'granted' ? 'text-emerald-700 dark:text-emerald-400' : u.notificationPermission === 'denied' ? 'text-red-600 dark:text-red-400 font-medium' : 'text-[var(--text-muted)]'}>
                      {u.notificationPermission === 'default' ? 'Never asked' : u.notificationPermission}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex items-center gap-2">
                      {u.status === 'pending' && canManage && currentUser && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const inv = await authService.sendInvite(u.id, currentUser);
                              setInviteDialog({ name: u.fullName, link: inv.inviteLink });
                            } catch (e: any) {
                              pushToast(e.message, 'error');
                            }
                          }}
                          className="text-[11px] font-medium text-[var(--brand-text)] hover:underline"
                        >
                          Copy invite
                        </button>
                      )}
                      {u.status === 'active' && canManage && u.id !== currentUser?.id && (
                        <button
                          type="button"
                          onClick={() => handleDeactivate(u.id, u.fullName)}
                          className="inline-flex items-center gap-1 text-[11px] text-red-600 hover:underline dark:text-red-400"
                        >
                          <UserX className="h-3 w-3" /> Deactivate
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Active Sessions */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Active device sessions</h2>
          {currentUser && (
            <button
              type="button"
              onClick={async () => {
                const res = await authService.logoutEverywhere(currentUser.id);
                pushToast(`Revoked ${res.revokedCount} session(s) for ${currentUser.fullName}.`, 'info');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs hover:bg-[var(--bg-hover)]"
            >
              <LogOut className="h-3.5 w-3.5" /> Log out everywhere
            </button>
          )}
        </div>
        <div className="divide-y divide-[var(--border-subtle)] text-xs">
          {db.sessions
            .filter((s) => s.active)
            .map((s) => {
              const u = db.users.find((x) => x.id === s.userId);
              return (
                <div key={s.id} className="flex items-center justify-between py-2">
                  <span>
                    <strong>{u?.fullName}</strong> · {s.device} ({s.browser})
                  </span>
                  <span className="text-[var(--text-muted)] tabular-nums">
                    Active {formatIST(s.lastActiveAt)}
                  </span>
                </div>
              );
            })}
        </div>
      </div>

      {/* Create User Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create staff account" subtitle="No password is set by the creator. An invite link valid for 24h is generated.">
        <form onSubmit={handleCreate} className="space-y-3">
          <input required placeholder="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm" />
          <input required placeholder="Mobile (+91 98480 00000)" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-mono-num" />
          <input placeholder="Email (optional)" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-3">
            <select value={role} onChange={(e) => setRole(e.target.value as Role)} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm">
              {Object.values(Role).map((r) => {
                const check = currentUser ? canAssignRole(currentUser.role, r) : { allowed: false };
                return (
                  <option key={r} value={r}>
                    {r} {!check.allowed ? '(restricted)' : ''}
                  </option>
                );
              })}
            </select>
            <input placeholder="Team" value={team} onChange={(e) => setTeam(e.target.value)} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm" />
          </div>
          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs">Cancel</button>
            <button type="submit" className="rounded-lg bg-[var(--brand)] px-4 py-2 text-xs font-semibold text-white">Send invite</button>
          </div>
        </form>
      </Modal>

      {/* Invite Link Dialog */}
      <Modal open={Boolean(inviteDialog)} onClose={() => setInviteDialog(null)} title={`One-time invite link for ${inviteDialog?.name}`}>
        <div className="space-y-3 text-xs">
          <p className="text-[var(--text-secondary)]">
            WhatsApp invite will be sent here once connected. Expires in 24 hours and after one use.
          </p>
          <div className="flex gap-2">
            <input readOnly value={inviteDialog?.link || ''} className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-[11px]" />
            <button
              type="button"
              onClick={() => {
                if (inviteDialog) navigator.clipboard?.writeText(inviteDialog.link);
                pushToast('Invite link copied.', 'success');
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--brand)] px-3 py-2 font-semibold text-white"
            >
              <Copy className="h-3.5 w-3.5" /> Copy
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
