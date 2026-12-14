/**
 * Helpers shared by every mock handler: errors in the API's shape, ids, dates, list queries.
 * Mirrors the behaviour of services/authentication-service so screens can't tell the difference.
 */
import type { Paginated } from "@/foundation/shared/types";

/** Thrown by handlers; turned into the same ApiError the real API produces. */
export class MockHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, code = "VALIDATION_FAILED", details?: Record<string, unknown>) =>
  new MockHttpError(400, code, message, details);
export const forbidden = (message = "You don't have permission to do that.", code = "FORBIDDEN") => new MockHttpError(403, code, message);
export const notFound = (what = "Resource", code = "NOT_FOUND") => new MockHttpError(404, code, `${what} not found.`);
export const conflict = (message: string, code = "CONFLICT") => new MockHttpError(409, code, message);
export const unauthorized = (message = "Your session has expired. Sign in again.", code = "UNAUTHORIZED") =>
  new MockHttpError(401, code, message);

/** Returned by a handler to make the client save a file (CSV exports, downloads). */
export interface MockFile {
  __file: true;
  name: string;
  type: string;
  content: string;
}
export const file = (name: string, content: string, type = "text/csv"): MockFile => ({ __file: true, name, type, content });

/* ── ids and time ───────────────────────────────────────────────────────── */

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
export function uid(prefix: string, length = 12): string {
  let s = "";
  const bytes = typeof crypto !== "undefined" && crypto.getRandomValues ? crypto.getRandomValues(new Uint8Array(length)) : null;
  for (let i = 0; i < length; i++) s += ALPHABET[(bytes ? bytes[i]! : Math.floor(Math.random() * 256)) % ALPHABET.length];
  return `${prefix}_${s}`;
}

export const nowIso = () => new Date().toISOString();
const DAY = 86_400_000;
export const daysAgo = (days: number, hours = 0) => new Date(Date.now() - days * DAY - hours * 3_600_000).toISOString();
export const daysFromNow = (days: number) => new Date(Date.now() + days * DAY).toISOString();
export const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

/** Deterministic pseudo-random numbers so seeded data looks the same on every reset. */
export function prng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min,
    pick: <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!,
    chance: (p: number) => next() < p,
  };
}

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 48);

/* ── query strings ──────────────────────────────────────────────────────── */

export type Query = Record<string, string | string[] | undefined>;

export const qs = {
  str: (q: Query, key: string): string | undefined => {
    const v = q[key];
    const s = Array.isArray(v) ? v[0] : v;
    return s === undefined || s === "" ? undefined : s;
  },
  list: (q: Query, key: string): string[] => {
    const v = q[key];
    return v === undefined ? [] : (Array.isArray(v) ? v : [v]).flatMap((s) => s.split(",")).filter(Boolean);
  },
  int: (q: Query, key: string, fallback: number): number => {
    const n = Number(qs.str(q, key));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
  },
  bool: (q: Query, key: string): boolean | undefined => {
    const s = qs.str(q, key);
    return s === undefined ? undefined : s === "true" || s === "1";
  },
};

/** Lower-case substring match on any of the given fields. */
export function matchesSearch(search: string | undefined, ...fields: (string | null | undefined)[]) {
  if (!search) return true;
  const needle = search.trim().toLowerCase();
  return fields.some((f) => f?.toLowerCase().includes(needle));
}

/** Inclusive YYYY-MM-DD range on an ISO timestamp. */
export function inDateRange(iso: string, from?: string, to?: string) {
  const day = iso.slice(0, 10);
  return (!from || day >= from) && (!to || day <= to);
}

type SortValue = string | number | boolean | null | undefined;

/**
 * Standard list response: `?page&pageSize&sort&order` over an already-filtered array.
 * `sorters` maps a sort key to the value to compare; unknown keys fall back to `defaultSort`.
 */
export function paginate<T>(
  rows: T[],
  query: Query,
  opts: { sorters?: Record<string, (row: T) => SortValue>; defaultSort?: string; defaultOrder?: "asc" | "desc"; maxPageSize?: number } = {},
): Paginated<T> {
  const pageSize = Math.min(qs.int(query, "pageSize", 25), opts.maxPageSize ?? 100);
  const sortKey = qs.str(query, "sort") ?? opts.defaultSort;
  const order = (qs.str(query, "order") ?? opts.defaultOrder ?? "asc") === "desc" ? -1 : 1;
  const sorter = sortKey ? (opts.sorters?.[sortKey] ?? opts.sorters?.[opts.defaultSort ?? ""]) : undefined;
  const sorted = sorter
    ? [...rows].sort((a, b) => {
        const x = sorter(a);
        const y = sorter(b);
        if (x === y) return 0;
        if (x === null || x === undefined) return 1;
        if (y === null || y === undefined) return -1;
        return (typeof x === "string" && typeof y === "string" ? x.localeCompare(y) : x < y ? -1 : 1) * order;
      })
    : rows;
  const total = sorted.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(qs.int(query, "page", 1), pageCount);
  return { items: sorted.slice((page - 1) * pageSize, page * pageSize), total, page, pageSize, pageCount };
}

/** CSV with a header row; values are quoted when needed. */
export function toCsv(headers: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  const cell = (v: string | number | boolean | null | undefined) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers, ...rows].map((r) => r.map(cell).join(",")).join("\n");
}

/** Pick only the keys present in `patch` (PATCH semantics). */
export function applyPatch<T extends object>(target: T, patch: Partial<T>, allowed: (keyof T)[]): (keyof T)[] {
  const changed: (keyof T)[] = [];
  for (const key of allowed) {
    if (patch[key] === undefined) continue;
    if (JSON.stringify(target[key]) !== JSON.stringify(patch[key])) changed.push(key);
    target[key] = patch[key] as T[keyof T];
  }
  return changed;
}
