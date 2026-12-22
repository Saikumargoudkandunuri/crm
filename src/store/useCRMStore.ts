import { create } from 'zustand';
import {
  CRMDatabase,
  PendingCall,
  User,
} from '../types/domain';
import { authService } from '../services/authService';
import { loadDb, subscribeDb } from '../services/storage';
import { getUserPendingCall } from '../utils/rules';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'warning' | 'info';
}

interface CRMStoreState {
  db: CRMDatabase;
  currentUser: User | null;
  pendingCallForUser: PendingCall | null;
  outcomeModalOpen: boolean;
  outcomeModalLeadId: string | null;
  commandPaletteOpen: boolean;
  toasts: ToastItem[];
  notificationBannerDismissedSession: boolean;

  init: () => Promise<void>;
  refresh: () => void;
  switchUser: (userId: string) => Promise<void>;
  openOutcomeModal: (leadId?: string) => void;
  closeOutcomeModal: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  pushToast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
  dismissNotificationBanner: () => void;
}

export const useCRMStore = create<CRMStoreState>((set, get) => ({
  db: loadDb(),
  currentUser: null,
  pendingCallForUser: null,
  outcomeModalOpen: false,
  outcomeModalLeadId: null,
  commandPaletteOpen: false,
  toasts: [],
  notificationBannerDismissedSession: false,

  init: async () => {
    const db = loadDb();
    const user = await authService.getCurrentUser();
    const pending = getUserPendingCall(user.id, db.pendingCalls) || null;
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', db.settings.theme === 'dark');
    }
    set({ db, currentUser: user, pendingCallForUser: pending });

    subscribeDb(() => {
      get().refresh();
    });
  },

  refresh: () => {
    const db = loadDb();
    const cur = get().currentUser;
    const updatedUser = cur
      ? db.users.find((u) => u.id === cur.id && u.status === 'active') ||
        db.users.find((u) => u.status === 'active') ||
        null
      : null;
    const pending = updatedUser ? getUserPendingCall(updatedUser.id, db.pendingCalls) || null : null;
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', db.settings.theme === 'dark');
    }
    set({ db: { ...db }, currentUser: updatedUser, pendingCallForUser: pending });
  },

  switchUser: async (userId: string) => {
    const user = await authService.switchDemoRole(userId);
    const db = loadDb();
    const pending = getUserPendingCall(user.id, db.pendingCalls) || null;
    set({
      currentUser: user,
      pendingCallForUser: pending,
      outcomeModalOpen: false,
      outcomeModalLeadId: null,
    });
    get().pushToast(`Viewing prototype as ${user.fullName} (${user.role})`, 'info');
  },

  openOutcomeModal: (leadId) => {
    const p = get().pendingCallForUser;
    set({ outcomeModalOpen: true, outcomeModalLeadId: leadId || p?.leadId || null });
  },

  closeOutcomeModal: () => {
    set({ outcomeModalOpen: false });
  },

  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),

  pushToast: (message, tone = 'info') => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, tone }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 4200);
  },

  dismissToast: (id) => {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },

  dismissNotificationBanner: () => {
    set({ notificationBannerDismissedSession: true });
  },
}));
