/**
 * The mock sign-in session, kept in localStorage (the dummy-auth stand-in for the API's httpOnly
 * refresh cookie). Read by the mock router to know who is calling.
 */
import type { MeResponse } from "@/services/api/types";

export const SESSION_STORAGE_KEY = "wn_session";
/** The signed-in profile as last computed from the mock database, so a page load can show the
 *  dashboard without first downloading and parsing the whole mock database. */
export const PROFILE_STORAGE_KEY = "wn_session_profile";

export interface MockSession {
  id: string;
  userId: string;
  rememberMe: boolean;
  createdAt: string;
  expiresAt: string;
}

const hasStorage = () => typeof window !== "undefined" && !!window.localStorage;

export function readSession(): MockSession | null {
  if (!hasStorage()) return null;
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    const s = raw ? (JSON.parse(raw) as MockSession) : null;
    if (!s?.userId || !s.expiresAt) return null;
    if (Date.parse(s.expiresAt) < Date.now()) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export function writeSession(session: MockSession) {
  if (hasStorage()) localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function clearSession() {
  if (!hasStorage()) return;
  localStorage.removeItem(SESSION_STORAGE_KEY);
  localStorage.removeItem(PROFILE_STORAGE_KEY);
}

/** The cached profile for the current session, or null (no session, other user, unreadable). */
export function readCachedProfile(): MeResponse | null {
  const session = readSession();
  if (!session) return null;
  try {
    const me = JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY) ?? "null") as MeResponse | null;
    return me?.user?.id === session.userId ? me : null;
  } catch {
    return null;
  }
}

export function writeCachedProfile(me: MeResponse | null) {
  if (!hasStorage()) return;
  if (me) localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(me));
  else localStorage.removeItem(PROFILE_STORAGE_KEY);
}
