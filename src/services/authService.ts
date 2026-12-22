import { Role, SessionRecord, User } from '../types/domain';
import {
  extractPhoneDigits10,
  isValidIndianPhone,
  makeId,
  normalizeIndianPhone,
} from '../utils/format';
import {
  canAssignRole,
  canDeactivateUser,
  evaluatePasswordStrength,
  leadNeedsNextStep,
} from '../utils/rules';
import {
  getStoredActiveUserId,
  loadDb,
  mutateDb,
  ServiceError,
  setStoredActiveUserId,
  simLatency,
} from './storage';

/**
 * PROTOTYPE ONLY: Real password hashing (Argon2id / bcrypt), HttpOnly server
 * sessions, rate limiting, and WhatsApp invite delivery will be implemented
 * with the backend API.
 */

const AVATAR_COLORS = ['#312e81', '#0f766e', '#1d4ed8', '#b45309', '#15803d', '#475569'];

export interface CreateUserInput {
  fullName: string;
  phone: string;
  role: Role;
  email?: string;
  team?: string;
}

export const authService = {
  async listUsers(): Promise<User[]> {
    await simLatency(15);
    return [...loadDb().users];
  },

  async getCurrentUser(): Promise<User> {
    await simLatency(10);
    const db = loadDb();
    const storedId = getStoredActiveUserId();
    const found = storedId ? db.users.find((u) => u.id === storedId && u.status === 'active') : undefined;
    if (found) return found;
    // Default to Manager (Priya Nair) so alerts, permissions & workflows are immediately rich
    const fallback = db.users.find((u) => u.role === Role.Manager && u.status === 'active') || db.users[0];
    setStoredActiveUserId(fallback.id);
    return fallback;
  },

  async switchDemoRole(userId: string): Promise<User> {
    await simLatency(10);
    const db = loadDb();
    const target = db.users.find((u) => u.id === userId && u.status === 'active');
    if (!target) {
      throw new ServiceError('NOT_FOUND', 'Selected user is not active.');
    }
    setStoredActiveUserId(target.id);
    return target;
  },

  async createUser(
    input: CreateUserInput,
    actor: User
  ): Promise<{ user: User; inviteToken: string; inviteLink: string }> {
    await simLatency(30);
    const roleCheck = canAssignRole(actor.role, input.role);
    if (!roleCheck.allowed) {
      throw new ServiceError('PERMISSION_DENIED', roleCheck.reason || 'Permission denied.');
    }
    if (!input.fullName.trim()) {
      throw new ServiceError('VALIDATION_ERROR', 'Full name is required.');
    }
    if (!isValidIndianPhone(input.phone)) {
      throw new ServiceError('VALIDATION_ERROR', 'Enter a valid 10-digit Indian mobile number (+91).');
    }
    const normalized = normalizeIndianPhone(input.phone);
    const digits10 = extractPhoneDigits10(normalized);

    const db = loadDb();
    if (db.users.some((u) => extractPhoneDigits10(u.phone) === digits10)) {
      throw new ServiceError('VALIDATION_ERROR', 'A staff account with this mobile number already exists.');
    }

    const token = `inv_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const newUser: User = {
      id: makeId('u'),
      fullName: input.fullName.trim(),
      phone: normalized,
      email: input.email?.trim() || undefined,
      role: input.role,
      team: input.team?.trim() || 'Sales',
      status: 'pending',
      avatarColor: AVATAR_COLORS[db.users.length % AVATAR_COLORS.length],
      notificationPermission: 'default',
      inviteToken: token,
      inviteExpiresAt: expiresAt,
      inviteUsed: false,
      createdAt: new Date().toISOString(),
    };

    mutateDb((d) => {
      d.users.push(newUser);
    });

    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return {
      user: newUser,
      inviteToken: token,
      inviteLink: `${origin}/#/activate?token=${token}`,
    };
  },

  async sendInvite(userId: string, actor: User): Promise<{ inviteToken: string; inviteLink: string; expiresAt: string }> {
    await simLatency(20);
    const db = loadDb();
    const target = db.users.find((u) => u.id === userId);
    if (!target) throw new ServiceError('NOT_FOUND', 'User not found.');
    const roleCheck = canAssignRole(actor.role, target.role);
    if (!roleCheck.allowed) {
      throw new ServiceError('PERMISSION_DENIED', roleCheck.reason || 'Not permitted.');
    }
    const token = `inv_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    mutateDb((d) => {
      const u = d.users.find((x) => x.id === userId);
      if (u) {
        u.inviteToken = token;
        u.inviteExpiresAt = expiresAt;
        u.inviteUsed = false;
      }
    });
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return {
      inviteToken: token,
      inviteLink: `${origin}/#/activate?token=${token}`,
      expiresAt,
    };
  },

  async validateInviteToken(
    token: string
  ): Promise<{ valid: boolean; user?: Pick<User, 'id' | 'fullName' | 'phone' | 'role'>; reason?: string }> {
    await simLatency(15);
    const db = loadDb();
    const user = db.users.find((u) => u.inviteToken === token);
    if (!user) return { valid: false, reason: 'Invite link is invalid.' };
    if (user.inviteUsed) return { valid: false, reason: 'This invite link has already been used.' };
    if (user.inviteExpiresAt && new Date(user.inviteExpiresAt).getTime() < Date.now()) {
      return { valid: false, reason: 'This invite link has expired (24-hour limit).' };
    }
    return {
      valid: true,
      user: { id: user.id, fullName: user.fullName, phone: user.phone, role: user.role },
    };
  },

  async completeInviteActivation(token: string, password: string): Promise<User> {
    await simLatency(30);
    const pwCheck = evaluatePasswordStrength(password);
    if (!pwCheck.valid) {
      throw new ServiceError('VALIDATION_ERROR', pwCheck.error || 'Weak password.');
    }
    const val = await this.validateInviteToken(token);
    if (!val.valid || !val.user) {
      throw new ServiceError('VALIDATION_ERROR', val.reason || 'Invite invalid.');
    }
    let activated!: User;
    mutateDb((d) => {
      const u = d.users.find((x) => x.id === val.user!.id)!;
      u.status = 'active';
      u.inviteUsed = true;
      u.passwordHashPrototype = `proto_hashed_${password.length}_${Date.now()}`;
      d.sessions.push({
        id: makeId('sess'),
        userId: u.id,
        device: typeof window !== 'undefined' && window.innerWidth < 768 ? 'Mobile browser' : 'Desktop browser',
        browser: 'Web Client',
        createdAt: new Date().toISOString(),
        lastActiveAt: new Date().toISOString(),
        active: true,
      });
      activated = { ...u };
    });
    return activated;
  },

  async requestPhoneActivationOtp(phone: string): Promise<{ neutralMessage: string; foundPending: boolean }> {
    await simLatency(25);
    if (!isValidIndianPhone(phone)) {
      throw new ServiceError('VALIDATION_ERROR', 'Enter a valid 10-digit Indian mobile number.');
    }
    const digits10 = extractPhoneDigits10(phone);
    const nowMs = Date.now();
    const hourAgo = nowMs - 3600 * 1000;

    let rateLimited = false;
    let foundPending = false;

    mutateDb((d) => {
      const recent = (d.otpAttemptsByPhone[digits10] || []).filter(
        (ts) => new Date(ts).getTime() >= hourAgo
      );
      if (recent.length >= 5) {
        rateLimited = true;
        return;
      }
      recent.push(new Date(nowMs).toISOString());
      d.otpAttemptsByPhone[digits10] = recent;
      foundPending = d.users.some(
        (u) => extractPhoneDigits10(u.phone) === digits10 && u.status === 'pending'
      );
    });

    if (rateLimited) {
      throw new ServiceError(
        'RATE_LIMITED',
        'Too many activation attempts for this number. Please wait an hour and try again.'
      );
    }

    // Neutral message that never leaks whether the mobile number exists
    return {
      neutralMessage:
        'If a pending Metal & More account matches this mobile number, a 6-digit verification code has been issued. (Prototype code: 123456)',
      foundPending,
    };
  },

  async verifyPhoneOtpAndActivate(phone: string, otp: string, password: string): Promise<User> {
    await simLatency(30);
    if (otp.trim() !== '123456') {
      throw new ServiceError('VALIDATION_ERROR', 'Invalid one-time code. (Prototype code is 123456)');
    }
    const pwCheck = evaluatePasswordStrength(password);
    if (!pwCheck.valid) {
      throw new ServiceError('VALIDATION_ERROR', pwCheck.error || 'Weak password.');
    }
    const digits10 = extractPhoneDigits10(phone);
    let activated: User | null = null;
    mutateDb((d) => {
      const u = d.users.find(
        (x) => extractPhoneDigits10(x.phone) === digits10 && x.status === 'pending'
      );
      if (!u) return;
      u.status = 'active';
      u.inviteUsed = true;
      u.passwordHashPrototype = `proto_hashed_${password.length}_${Date.now()}`;
      activated = { ...u };
    });
    if (!activated) {
      throw new ServiceError(
        'VALIDATION_ERROR',
        'If a pending account exists, please confirm your mobile number or ask HR for a fresh invite.'
      );
    }
    return activated;
  },

  async updateUserRole(userId: string, newRole: Role, actor: User): Promise<User> {
    await simLatency(20);
    if (actor.id === userId) {
      throw new ServiceError('PERMISSION_DENIED', 'Nobody can promote or change their own role.');
    }
    const check = canAssignRole(actor.role, newRole);
    if (!check.allowed) {
      throw new ServiceError('PERMISSION_DENIED', check.reason || 'Role assignment blocked.');
    }
    let updated!: User;
    mutateDb((d) => {
      const u = d.users.find((x) => x.id === userId);
      if (!u) throw new ServiceError('NOT_FOUND', 'User not found.');
      const oldRole = u.role;
      u.role = newRole;
      // Record role change in timeline of first active lead or general log
      d.timeline.push({
        id: makeId('ev'),
        leadId: d.leads[0]?.id || 'system',
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        category: 'System',
        type: 'role_changed',
        summary: `Changed ${u.fullName}'s role from ${oldRole} to ${newRole}`,
        source: 'web',
        createdAt: new Date().toISOString(),
      });
      updated = { ...u };
    });
    return updated;
  },

  async deactivateUser(
    userId: string,
    actor: User
  ): Promise<{ reassignedLeadIds: string[]; reassignedVisitIds: string[] }> {
    await simLatency(30);
    const db = loadDb();
    const target = db.users.find((u) => u.id === userId);
    if (!target) throw new ServiceError('NOT_FOUND', 'User not found.');
    const check = canDeactivateUser(actor, target, db.users);
    if (!check.allowed) {
      throw new ServiceError('PERMISSION_DENIED', check.reason || 'Cannot deactivate user.');
    }

    const reassignedLeadIds: string[] = [];
    const reassignedVisitIds: string[] = [];
    const nowIso = new Date().toISOString();

    mutateDb((d) => {
      const u = d.users.find((x) => x.id === userId)!;
      u.status = 'deactivated';
      // Revoke sessions
      d.sessions.forEach((s) => {
        if (s.userId === userId) s.active = false;
      });
      // Move open leads to manager pool as "Needs next step" (close open follow-ups owned by them so Rule 1 surfaces them)
      for (const lead of d.leads) {
        if (
          lead.ownerId === userId &&
          lead.stage !== 'Won' &&
          lead.stage !== 'Lost' &&
          lead.stage !== 'Archived'
        ) {
          lead.ownerId = null;
          lead.inManagerPool = true;
          lead.version += 1;
          lead.updatedAt = nowIso;
          reassignedLeadIds.push(lead.id);
          // Cancel open follow-ups owned by deactivated user so it explicitly surfaces in "Needs next step"
          d.followUps.forEach((f) => {
            if (f.leadId === lead.id && f.ownerId === userId && f.status === 'open') {
              f.status = 'cancelled';
            }
          });
          d.timeline.push({
            id: makeId('ev'),
            leadId: lead.id,
            actorId: actor.id,
            actorName: actor.fullName,
            actorRole: actor.role,
            category: 'Assignments',
            type: 'user_deactivated_pool',
            summary: `${u.fullName} deactivated — moved to Manager Pool (Needs next step)`,
            detail: leadNeedsNextStep(lead, d.followUps)
              ? 'Flagged for manager follow-up assignment.'
              : 'Reassigned cleanly.',
            source: 'system',
            createdAt: nowIso,
          });
        }
      }
      // Move scheduled site visits to manager pool
      for (const sv of d.siteVisits) {
        if (sv.assigneeId === userId && sv.status === 'scheduled') {
          sv.assigneeId = null;
          sv.version += 1;
          sv.updatedAt = nowIso;
          reassignedVisitIds.push(sv.id);
          d.timeline.push({
            id: makeId('ev'),
            leadId: sv.leadId,
            actorId: actor.id,
            actorName: actor.fullName,
            actorRole: actor.role,
            category: 'Visits',
            type: 'site_visit_reassigned',
            summary: `Site visit unassigned (${u.fullName} deactivated)`,
            detail: 'Moved to Manager Pool.',
            source: 'system',
            createdAt: nowIso,
          });
        }
      }
    });

    return { reassignedLeadIds, reassignedVisitIds };
  },

  async listSessions(userId?: string): Promise<SessionRecord[]> {
    await simLatency(10);
    const db = loadDb();
    return db.sessions.filter((s) => s.active && (!userId || s.userId === userId));
  },

  async logoutEverywhere(userId: string): Promise<{ revokedCount: number }> {
    let revokedCount = 0;
    mutateDb((d) => {
      d.sessions.forEach((s) => {
        if (s.userId === userId && s.active) {
          s.active = false;
          revokedCount++;
        }
      });
    });
    return { revokedCount };
  },

  async completeFirstAdminSetup(input: { fullName: string; phone: string; email?: string; password: string }): Promise<User> {
    const pw = evaluatePasswordStrength(input.password);
    if (!pw.valid) throw new ServiceError('VALIDATION_ERROR', pw.error || 'Weak password.');
    if (!isValidIndianPhone(input.phone)) throw new ServiceError('VALIDATION_ERROR', 'Invalid +91 mobile number.');
    let created!: User;
    mutateDb((d) => {
      const admin: User = {
        id: makeId('u_admin'),
        fullName: input.fullName.trim(),
        phone: normalizeIndianPhone(input.phone),
        email: input.email?.trim(),
        role: Role.Administrator,
        team: 'Leadership',
        status: 'active',
        avatarColor: '#312e81',
        notificationPermission: 'default',
        passwordHashPrototype: `proto_admin_${Date.now()}`,
        createdAt: new Date().toISOString(),
      };
      d.users.unshift(admin);
      d.settings.firstAdminSetupDone = true;
      created = admin;
    });
    setStoredActiveUserId(created.id);
    return created;
  },
};
