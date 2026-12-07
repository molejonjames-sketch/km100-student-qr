import type { ClassSession, SessionAttendance, Student, UserProfile } from '../types';
import { createSeedData, DEMO_ACCOUNTS, type DemoAccount } from './demoSeed';

const DB_NAME = 'km100-student-qr-db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';

const LS_PREFIX = 'km100-student-qr:';
export const AUTH_STORAGE_KEY = `${LS_PREFIX}demo_session`;

export interface LocalSnapshot {
  students: Student[];
  sessions: ClassSession[];
  attendance: SessionAttendance[];
  batches: string[];
  profiles: DemoAccount[];
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet<T>(key: string, value: T): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function lsGet<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(`${LS_PREFIX}${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function lsSet<T>(key: string, value: T): void {
  try {
    localStorage.setItem(`${LS_PREFIX}${key}`, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors if IDB succeeded
  }
}

export async function loadLocalSnapshot(): Promise<LocalSnapshot> {
  const fromIdb = await idbGet<LocalSnapshot>('snapshot');
  if (fromIdb && Array.isArray(fromIdb.students)) {
    if (!Array.isArray(fromIdb.profiles)) {
      fromIdb.profiles = DEMO_ACCOUNTS.map((a) => ({ ...a }));
      await saveLocalSnapshot(fromIdb);
    }
    return fromIdb;
  }

  const fromLs = lsGet<LocalSnapshot>('snapshot');
  if (fromLs && Array.isArray(fromLs.students)) {
    if (!Array.isArray(fromLs.profiles)) {
      fromLs.profiles = DEMO_ACCOUNTS.map((a) => ({ ...a }));
    }
    await idbSet('snapshot', fromLs);
    return fromLs;
  }

  const seeded = createSeedData();
  await saveLocalSnapshot(seeded);
  return seeded;
}

export async function saveLocalSnapshot(snapshot: LocalSnapshot): Promise<void> {
  await idbSet('snapshot', snapshot);
  lsSet('snapshot', snapshot);
}

/**
 * Reads only the cached batch/section names without seeding demo data.
 * Used in live Supabase mode to preserve batches created before a reload.
 */
export async function loadLocalBatches(): Promise<string[]> {
  const fromIdb = await idbGet<LocalSnapshot>('snapshot');
  if (fromIdb && Array.isArray(fromIdb.batches)) return fromIdb.batches;
  const fromLs = lsGet<LocalSnapshot>('snapshot');
  if (fromLs && Array.isArray(fromLs.batches)) return fromLs.batches;
  return [];
}

const DEFAULT_REMOVED_BATCHES = ['Batch 2026-A', 'Batch 2026-B'];

export async function loadRemovedBatches(): Promise<string[]> {
  const fromIdb = await idbGet<string[]>('removed_batches');
  if (Array.isArray(fromIdb)) return fromIdb;
  const fromLs = lsGet<string[]>('removed_batches');
  if (Array.isArray(fromLs)) return fromLs;
  await saveRemovedBatches(DEFAULT_REMOVED_BATCHES);
  return [...DEFAULT_REMOVED_BATCHES];
}

export async function saveRemovedBatches(batches: string[]): Promise<void> {
  const unique = Array.from(new Set(batches.map((b) => b.trim()).filter(Boolean)));
  await idbSet('removed_batches', unique);
  lsSet('removed_batches', unique);
}

export async function resetLocalSnapshot(): Promise<LocalSnapshot> {
  const seeded = createSeedData();
  await saveLocalSnapshot(seeded);
  return seeded;
}

export function loadDemoUser(): UserProfile | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as UserProfile) : null;
  } catch {
    return null;
  }
}

export function saveDemoUser(user: UserProfile | null): void {
  try {
    if (!user) {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    } else {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
    }
  } catch {
    // Ignore
  }
}
