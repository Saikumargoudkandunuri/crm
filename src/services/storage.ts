import { CRMDatabase } from '../types/domain';
import { createSeedDatabase } from './seedData';
import { clearAllFileBlobs } from '../utils/indexedDbFiles';

const STORAGE_KEY = 'mm_interiors_crm_v1';
const CURRENT_USER_KEY = 'mm_interiors_active_user_id';
const SCHEMA_VERSION = 1;

export class ServiceError extends Error {
  code:
    | 'PERMISSION_DENIED'
    | 'VALIDATION_ERROR'
    | 'VERSION_CONFLICT'
    | 'CALL_OUTCOME_PENDING'
    | 'DUPLICATE_FILE'
    | 'NOT_FOUND'
    | 'RATE_LIMITED'
    | 'GATE_BLOCKED';
  meta?: Record<string, unknown>;

  constructor(code: ServiceError['code'], message: string, meta?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.meta = meta;
  }
}

type Listener = () => void;
const listeners = new Set<Listener>();
let memoryDb: CRMDatabase | null = null;

export function subscribeDb(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify() {
  listeners.forEach((fn) => fn());
}

export function loadDb(): CRMDatabase {
  if (memoryDb) return memoryDb;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CRMDatabase;
      if (parsed && parsed.schemaVersion === SCHEMA_VERSION && Array.isArray(parsed.leads)) {
        memoryDb = parsed;
        return memoryDb;
      }
    }
  } catch {
    // fall through to seed
  }
  memoryDb = createSeedDatabase();
  saveDb(memoryDb);
  return memoryDb;
}

export function saveDb(db: CRMDatabase): void {
  memoryDb = db;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (err) {
    console.warn('localStorage quota warning', err);
  }
  notify();
}

export function mutateDb<T>(mutator: (db: CRMDatabase) => T): T {
  const db = loadDb();
  const result = mutator(db);
  saveDb(db);
  return result;
}

export function cloneDbSnapshot(): CRMDatabase {
  return JSON.parse(JSON.stringify(loadDb())) as CRMDatabase;
}

export function restoreDbSnapshot(snapshot: CRMDatabase): void {
  saveDb(snapshot);
}

export async function resetDemoDatabase(): Promise<CRMDatabase> {
  await clearAllFileBlobs();
  const fresh = createSeedDatabase();
  saveDb(fresh);
  try {
    localStorage.setItem(CURRENT_USER_KEY, fresh.users[2].id); // Manager default or CEO
  } catch {
    // ignore
  }
  return fresh;
}

export function getStoredActiveUserId(): string | null {
  try {
    return localStorage.getItem(CURRENT_USER_KEY);
  } catch {
    return null;
  }
}

export function setStoredActiveUserId(userId: string): void {
  try {
    localStorage.setItem(CURRENT_USER_KEY, userId);
  } catch {
    // ignore
  }
  notify();
}

/** Tiny async micro-delay simulating API round-trip while staying snappy */
export async function simLatency(ms = 20): Promise<void> {
  if (ms <= 0) return;
  await new Promise((r) => setTimeout(r, ms));
}

export function detectDeviceSource(): 'web' | 'mobile' {
  if (typeof window === 'undefined') return 'web';
  return window.innerWidth < 768 ? 'mobile' : 'web';
}
