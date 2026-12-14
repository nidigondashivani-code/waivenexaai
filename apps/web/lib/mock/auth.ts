/**
 * Dummy authentication: checks credentials against the mock database (the demo accounts plus any
 * account created through the app) and keeps the session in localStorage. Used by the mock auth
 * adapter; the same functions back the mock `/auth/*` routes.
 */
import type { AuthResponse, MeResponse } from "@/lib/api/types";
import { getDb, persist } from "./db";
import { daysFromNow, nowIso, uid } from "./http";
import { clearSession, readSession, writeSession, type MockSession } from "./session";
import { table, type AccountRow, type MockDb, type SessionRow } from "./core/tables";
import { myMemberships, publicUser } from "./core/views";
import { browserName, currentUserAgent, MOCK_IP } from "./core/logs";

export type SignInFailure = "INVALID_CREDENTIALS" | "EMAIL_NOT_VERIFIED" | "ACCOUNT_DISABLED";

export function findAccount(db: MockDb, email: string) {
  const needle = email.trim().toLowerCase();
  return db.accounts.find((a) => a.email.toLowerCase() === needle);
}

/** Create a session for `account`, store it in the browser and record it as a device. */
export function startSession(db: MockDb, account: AccountRow, rememberMe: boolean): AuthResponse {
  const now = nowIso();
  const session: MockSession = { id: uid("ses"), userId: account.id, rememberMe, createdAt: now, expiresAt: daysFromNow(rememberMe ? 30 : 1) };
  writeSession(session);
  table<SessionRow>(db, "sessions").unshift({
    id: session.id,
    userId: account.id,
    userAgent: currentUserAgent(),
    ip: MOCK_IP,
    location: "Bengaluru, IN",
    rememberMe,
    createdAt: now,
    lastUsedAt: now,
    expiresAt: session.expiresAt,
    revokedAt: null,
  });
  account.lastLoginAt = now;
  db.activity.unshift({
    id: uid("act"),
    organizationId: null,
    userId: account.id,
    category: "AUTH",
    action: "auth.login",
    description: `${account.name} signed in`,
    actor: { type: "user", user: { id: account.id, name: account.name, email: account.email, avatarUrl: account.avatarUrl }, apiKeyId: null, label: account.email },
    target: null,
    ip: MOCK_IP,
    userAgent: currentUserAgent(),
    browser: browserName(currentUserAgent()),
    scope: "account",
    metadata: { method: "password", rememberMe },
    createdAt: now,
  });
  persist();
  return {
    accessToken: `mock.${session.id}`,
    tokenType: "Bearer",
    expiresIn: 900,
    user: publicUser(account),
    session: { id: session.id, expiresAt: session.expiresAt, rememberMe },
  };
}

export function signIn(email: string, password: string, rememberMe: boolean): { ok: true; auth: AuthResponse } | { ok: false; code: SignInFailure } {
  const db = getDb();
  const account = findAccount(db, email);
  if (!account || !account.password || account.password !== password) return { ok: false, code: "INVALID_CREDENTIALS" };
  if (!account.emailVerified) return { ok: false, code: "EMAIL_NOT_VERIFIED" };
  const memberships = db.memberships.filter((m) => m.userId === account.id);
  if (memberships.length > 0 && memberships.every((m) => m.status === "DEACTIVATED")) return { ok: false, code: "ACCOUNT_DISABLED" };
  return { ok: true, auth: startSession(db, account, rememberMe) };
}

/** The signed-in profile, or null when the stored session is missing, expired or revoked. */
export function currentProfile(): MeResponse | null {
  const session = readSession();
  if (!session) return null;
  const db = getDb();
  const row = table<SessionRow>(db, "sessions").find((s) => s.id === session.id);
  const account = db.accounts.find((a) => a.id === session.userId);
  if (!account || row?.revokedAt) {
    clearSession();
    return null;
  }
  if (row) row.lastUsedAt = nowIso();
  return { user: publicUser(account), memberships: myMemberships(db, account.id) };
}

export function signOut() {
  const session = readSession();
  if (session) {
    const db = getDb();
    const row = table<SessionRow>(db, "sessions").find((s) => s.id === session.id);
    if (row) row.revokedAt = nowIso();
    persist();
  }
  clearSession();
}
