/**
 * The mock database: seeded on first use, kept in localStorage so changes survive reloads, and
 * resettable from the UI (`resetMockDb()`). Bump DB_VERSION when seed shapes change.
 */
import { DEMO_PASSWORD } from "@/lib/auth/demo-accounts";
import { nowIso } from "./http";
import { seedCore } from "./core/seed";
import type { MockDb } from "./core/tables";
import { mockModules } from "./modules";
import { seedKnowledgeDemo } from "./modules/knowledge";

const STORAGE_KEY = "wn_mock_db";
export const DB_VERSION = 3;

let db: MockDb | null = null;

function seed(): MockDb {
  const fresh = { version: DB_VERSION, seededAt: nowIso(), demoPassword: DEMO_PASSWORD, ...seedCore() } as MockDb;
  for (const m of mockModules) m.seed?.(fresh);
  return fresh;
}

export function getDb(): MockDb {
  if (db) return db;
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const saved = raw ? (JSON.parse(raw) as MockDb) : null;
      // Reseed when NEXT_PUBLIC_MOCK_PASSWORD changed: the saved accounts still have the old password.
      if (saved?.version === DB_VERSION && saved.demoPassword === DEMO_PASSWORD) {
        db = saved;
        if (seedKnowledgeDemo(db)) persist();
        return db;
      }
    } catch {
      // Corrupt or unreadable: fall through and reseed.
    }
  }
  db = seed();
  write();
  return db;
}

let pending: ReturnType<typeof setTimeout> | null = null;

function write() {
  if (pending) clearTimeout(pending);
  pending = null;
  if (!db || typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Quota exceeded (large uploads): keep working in memory.
  }
}

/**
 * Save the database. Serialising all of it is the slow part, so writes in quick succession are
 * combined into one, shortly after the last change, and anything pending is written before the
 * page is hidden or closed. Tests write straight away.
 */
export function persist() {
  if (!db || typeof window === "undefined") return;
  if (process.env.NODE_ENV === "test") return write();
  pending ??= setTimeout(write, 300);
}

/** Write any pending change now. */
export function flushPersist() {
  if (pending) write();
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flushPersist);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushPersist();
  });
}

/** Throw away every change and start again from the seed data. */
export function resetMockDb() {
  db = seed();
  write();
}
