/**
 * The active auth provider, chosen by NEXT_PUBLIC_AUTH_PROVIDER (config/runtime.ts).
 *
 * To add Supabase Auth later: write `supabase.ts` implementing AuthAdapter (signInWithPassword,
 * getSession, onAuthStateChange → onSessionEnded, signOut), add "supabase" to AuthProviderKind and
 * return it here. Pages, guards and modules don't change.
 */
import { AUTH_PROVIDER } from "@/config/runtime";
import { apiAuthAdapter } from "./api";
import { mockAuthAdapter } from "./mock";
import type { AuthAdapter } from "./types";

export const authAdapter: AuthAdapter = AUTH_PROVIDER === "api" ? apiAuthAdapter : mockAuthAdapter;
export type { AuthAdapter, SignInInput, SignInResult } from "./types";
