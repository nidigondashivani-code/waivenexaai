/**
 * The mock sign-in session, kept in localStorage (the dummy-auth stand-in for the API's httpOnly
 * refresh cookie). Read by the mock router to know who is calling.
 */
export const SESSION_STORAGE_KEY = "wn_session";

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
  if (hasStorage()) localStorage.removeItem(SESSION_STORAGE_KEY);
}
