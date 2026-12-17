import { getDb, persist } from "./db";
import * as operations from "./auth-operations";
import { readSession, writeCachedProfile } from "./session";

export type { SignInFailure } from "./auth-operations";

// Standalone adapter calls own persistence. Requests through the mock router already persist once.
export function signIn(email: string, password: string, rememberMe: boolean) {
  const result = operations.signIn(getDb(), email, password, rememberMe);
  if (result.ok) persist();
  return result;
}

/** The signed-in profile, fresh from the mock database; also refreshes the cached copy. */
export function currentProfile() {
  const me = readSession() ? operations.currentProfile(getDb()) : null;
  writeCachedProfile(me);
  return me;
}

export function signOut() {
  if (!readSession()) return;
  operations.signOut(getDb());
  persist();
}
