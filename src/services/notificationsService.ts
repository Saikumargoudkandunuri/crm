import {
  NotificationItem,
  NotificationPermissionState,
  NotificationPriority,
  NotificationType,
  Role,
} from '../types/domain';
import { getFirstName, makeId } from '../utils/format';
import { isPendingCallAlertable, isQuietHoursIST } from '../utils/rules';
import { loadDb, mutateDb, simLatency } from './storage';

/**
 * BACKEND CONTRACT: NotificationService
 * In production, replace pushNotification / runReminderSweep with:
 * - Firebase Cloud Messaging (FCM) / Web Push VAPID server sender
 * - Scheduled worker running every 30-60s for due follow-ups & escalations
 * - WhatsApp Business API template notifications (optional channel)
 */

export interface CreateNotificationInput {
  userId: string;
  leadId?: string;
  projectId?: string;
  type: NotificationType;
  priority: NotificationPriority;
  title: string;
  body: string; // Never include full phone number! First name + short reason only.
  dedupeKey: string;
  forceBypassQuietHours?: boolean;
}

export interface NotificationCoverageRow {
  userId: string;
  fullName: string;
  role: Role;
  team: string;
  permission: NotificationPermissionState;
  unreadCount: number;
}

function sendBrowserNotificationIfPermitted(item: NotificationItem): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    const n = new Notification(item.title, {
      body: item.body,
      tag: item.dedupeKey,
      icon: '/icon.svg',
    });
    n.onclick = () => {
      window.focus();
      if (item.leadId) {
        window.location.hash = `#/leads/${item.leadId}`;
      } else if (item.projectId) {
        window.location.hash = `#/projects/${item.projectId}`;
      }
      n.close();
    };
  } catch {
    // ignore browser notification runtime issues
  }
}

export const notificationsService = {
  async listInbox(userId: string): Promise<NotificationItem[]> {
    await simLatency(10);
    const db = loadDb();
    return db.notifications
      .filter((n) => n.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  async getUnreadCount(userId: string): Promise<number> {
    const db = loadDb();
    return db.notifications.filter((n) => n.userId === userId && !n.read).length;
  },

  async markRead(notificationId: string): Promise<void> {
    mutateDb((db) => {
      const n = db.notifications.find((x) => x.id === notificationId);
      if (n) n.read = true;
    });
  },

  async markAllRead(userId: string): Promise<void> {
    mutateDb((db) => {
      db.notifications.forEach((n) => {
        if (n.userId === userId) n.read = true;
      });
    });
  },

  pushSync(input: CreateNotificationInput, now: Date = new Date()): NotificationItem | null {
    let created: NotificationItem | null = null;
    mutateDb((db) => {
      // Deduplicate: one per event per user
      if (db.notifications.some((n) => n.userId === input.userId && n.dedupeKey === input.dedupeKey)) {
        return;
      }
      // Respect quiet hours for non-critical items
      if (
        !input.forceBypassQuietHours &&
        input.priority !== 'critical' &&
        isQuietHoursIST(db.settings.quietHoursStart, db.settings.quietHoursEnd, now)
      ) {
        return;
      }
      // Daily cap with priority ordering
      const startOfDay = new Date(now);
      startOfDay.setHours(0, 0, 0, 0);
      const todayCount = db.notifications.filter(
        (n) => n.userId === input.userId && new Date(n.createdAt).getTime() >= startOfDay.getTime()
      ).length;
      if (todayCount >= db.settings.dailyNotificationCap && input.priority === 'normal') {
        return;
      }
      const item: NotificationItem = {
        id: makeId('notif'),
        userId: input.userId,
        leadId: input.leadId,
        projectId: input.projectId,
        type: input.type,
        priority: input.priority,
        title: input.title,
        body: input.body,
        dedupeKey: input.dedupeKey,
        read: false,
        createdAt: now.toISOString(),
      };
      db.notifications.unshift(item);
      created = item;
    });
    if (created) {
      sendBrowserNotificationIfPermitted(created);
    }
    return created;
  },

  async pushNotification(input: CreateNotificationInput): Promise<NotificationItem | null> {
    await simLatency(10);
    return this.pushSync(input);
  },

  async setPermissionStatus(userId: string, status: NotificationPermissionState): Promise<void> {
    mutateDb((db) => {
      const u = db.users.find((x) => x.id === userId);
      if (u) u.notificationPermission = status;
    });
  },

  async requestBrowserPermissionAndSync(userId: string): Promise<NotificationPermissionState> {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      await this.setPermissionStatus(userId, 'denied');
      return 'denied';
    }
    const res = await Notification.requestPermission();
    const mapped: NotificationPermissionState =
      res === 'granted' ? 'granted' : res === 'denied' ? 'denied' : 'default';
    await this.setPermissionStatus(userId, mapped);
    return mapped;
  },

  async sendTestNotification(userId: string): Promise<void> {
    const item = await this.pushNotification({
      userId,
      type: 'manager_alert',
      priority: 'critical',
      title: 'Metal & More CRM — Test alert',
      body: 'Browser and in-app reminders are working.',
      dedupeKey: `test_${Date.now()}`,
      forceBypassQuietHours: true,
    });
    if (!item && typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      new Notification('Metal & More CRM — Test alert', {
        body: 'Browser notifications are enabled.',
      });
    }
  },

  async getCoverageTable(): Promise<NotificationCoverageRow[]> {
    await simLatency(15);
    const db = loadDb();
    return db.users
      .filter((u) => u.status === 'active')
      .map((u) => ({
        userId: u.id,
        fullName: u.fullName,
        role: u.role,
        team: u.team,
        permission: u.notificationPermission,
        unreadCount: db.notifications.filter((n) => n.userId === u.id && !n.read).length,
      }));
  },

  async runReminderSweep(now: Date = new Date()): Promise<number> {
    const db = loadDb();
    let count = 0;
    const managers = db.users.filter(
      (u) => u.status === 'active' && (u.role === Role.Manager || u.role === Role.CEO || u.role === Role.Administrator)
    );

    // 1. Follow-up due / 15m before / overdue
    for (const fu of db.followUps) {
      if (fu.status !== 'open' || !fu.ownerId) continue;
      const lead = db.leads.find((l) => l.id === fu.leadId);
      if (!lead) continue;
      const diffMin = (new Date(fu.dueAt).getTime() - now.getTime()) / 60000;
      const first = getFirstName(lead.customerName);
      if (diffMin < -1) {
        if (
          this.pushSync(
            {
              userId: fu.ownerId,
              leadId: lead.id,
              type: 'followup_overdue',
              priority: 'high',
              title: 'Follow-up overdue',
              body: `${first}: ${fu.reason.slice(0, 60)}`,
              dedupeKey: `${fu.id}:overdue`,
            },
            now
          )
        ) count++;
      } else if (diffMin <= 2 && diffMin >= -1) {
        if (
          this.pushSync(
            {
              userId: fu.ownerId,
              leadId: lead.id,
              type: 'followup_due',
              priority: 'high',
              title: 'Follow-up due now',
              body: `${first}: ${fu.reason.slice(0, 60)}`,
              dedupeKey: `${fu.id}:due`,
            },
            now
          )
        ) count++;
      } else if (diffMin <= 15 && diffMin > 2) {
        if (
          this.pushSync(
            {
              userId: fu.ownerId,
              leadId: lead.id,
              type: 'followup_soon',
              priority: 'normal',
              title: 'Follow-up in 15 min',
              body: `${first}: ${fu.reason.slice(0, 60)}`,
              dedupeKey: `${fu.id}:soon`,
            },
            now
          )
        ) count++;
      }
    }

    // 2. Pending calls over threshold -> alert managers
    for (const pc of db.pendingCalls) {
      if (!isPendingCallAlertable(pc, db.settings.pendingCallAlertMinutes, now)) continue;
      const lead = db.leads.find((l) => l.id === pc.leadId);
      const caller = db.users.find((u) => u.id === pc.userId);
      if (!lead || !caller) continue;
      for (const m of managers) {
        if (
          this.pushSync(
            {
              userId: m.id,
              leadId: lead.id,
              type: 'call_outcome_pending',
              priority: 'critical',
              title: `Pending call outcome (>${db.settings.pendingCallAlertMinutes}m)`,
              body: `${getFirstName(caller.fullName)} has not logged outcome for ${getFirstName(lead.customerName)}.`,
              dedupeKey: `${pc.id}:alert:${m.id}`,
            },
            now
          )
        ) count++;
      }
    }

    // 3. Untouched New leads > threshold -> alert managers
    for (const lead of db.leads) {
      if (lead.stage !== 'New' || lead.ownerId) continue;
      const ageMin = (now.getTime() - new Date(lead.createdAt).getTime()) / 60000;
      if (ageMin >= db.settings.untouchedNewLeadMinutes) {
        for (const m of managers) {
          if (
            this.pushSync(
              {
                userId: m.id,
                leadId: lead.id,
                type: 'lead_untouched',
                priority: 'high',
                title: `New lead untouched (${Math.round(ageMin)}m)`,
                body: `${getFirstName(lead.customerName)} in ${lead.locality} is still unclaimed.`,
                dedupeKey: `untouched:${lead.id}:${m.id}`,
              },
              now
            )
          ) count++;
        }
      }
    }
    return count;
  },

  /** Prototype helper: trigger synthetic CRM notification events to verify the flow */
  async simulateEvent(kind: 'new_lead' | 'due_followup' | 'quote_uploaded', targetUserId: string): Promise<void> {
    const db = loadDb();
    const lead = db.leads[5] || db.leads[0];
    const first = getFirstName(lead.customerName);
    if (kind === 'new_lead') {
      await this.pushNotification({
        userId: targetUserId,
        leadId: db.leads[29]?.id || lead.id,
        type: 'new_lead',
        priority: 'high',
        title: 'New lead arrived (Prototype)',
        body: `Anil in Kokapet inquired via Estimator.`,
        dedupeKey: `sim_new_${Date.now()}`,
        forceBypassQuietHours: true,
      });
    } else if (kind === 'due_followup') {
      await this.pushNotification({
        userId: targetUserId,
        leadId: lead.id,
        type: 'followup_due',
        priority: 'high',
        title: 'Follow-up due now (Prototype)',
        body: `${first} requested a callback regarding kitchen finish.`,
        dedupeKey: `sim_fu_${Date.now()}`,
        forceBypassQuietHours: true,
      });
    } else {
      await this.pushNotification({
        userId: targetUserId,
        leadId: lead.id,
        type: 'quotation_uploaded',
        priority: 'normal',
        title: 'Quotation revised (Prototype)',
        body: `Q-0123 v3 uploaded for ${first}.`,
        dedupeKey: `sim_q_${Date.now()}`,
        forceBypassQuietHours: true,
      });
    }
  },
};
