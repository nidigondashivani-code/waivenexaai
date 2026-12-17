/**
 * Helpers for testing mock API modules: start from fresh seed data, sign in as a demo account and
 * call routes exactly like the screens do.
 *
 *   beforeEach(() => signInAs("admin"));
 *   const page = await call<Paginated<Member>>("GET", `${ORG}/users?page=1&pageSize=10`);
 */
import { mockRequest, resetMockDb } from "@/services/mock";
import { signIn } from "@/services/mock/auth";
import { DEMO_PASSWORD } from "@/services/auth/demo-accounts";
import { DEMO_ORG_ID } from "@/services/mock/core/seed";
import { ApiError } from "@/services/api/client";

export const ORG = `/organizations/${DEMO_ORG_ID}`;

const EMAILS = {
  superadmin: "superadmin@waivenexa.ai",
  admin: "admin@waivenexa.ai",
  manager: "manager@waivenexa.ai",
  employee: "employee@waivenexa.ai",
} as const;

export function signInAs(who: keyof typeof EMAILS) {
  localStorage.clear();
  resetMockDb();
  const result = signIn(EMAILS[who], DEMO_PASSWORD!, true);
  if (!result.ok) throw new Error(`demo sign-in failed: ${result.code}`);
}

export const call = <T = unknown>(method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown) => mockRequest<T>(method, path, body);

/** The ApiError a call fails with (or throws if it succeeds). */
export async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (e) {
    if (e instanceof ApiError) return e;
    throw e;
  }
  throw new Error("expected the call to fail");
}
