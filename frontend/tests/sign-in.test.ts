import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ApiError } from "@/services/api/client";
import { signInErrorMessage } from "@/services/api/errors";
import { mockAuthAdapter } from "@/services/auth/adapters/mock";
import { DEMO_PASSWORD } from "@/services/auth/demo-accounts";
import { resolveAppRole } from "@/services/auth/roles";
import { landingPath } from "@/services/auth/landing";
import { resetMockDb } from "@/services/mock";

const signIn = async (email: string, password = DEMO_PASSWORD!) => {
  const result = await mockAuthAdapter.signIn({ email, password, rememberMe: true });
  if (result.status !== "signed-in") throw new Error("expected a session");
  return result.me;
};

beforeEach(() => {
  localStorage.clear();
  resetMockDb();
});

describe("landing page per role", () => {
  it("gives every invited role its dashboard", () => {
    expect(resolveAppRole({ appRole: "SUPER_ADMIN" }, "OWNER")).toBe("SUPER_ADMIN");
    expect(resolveAppRole({}, "OWNER")).toBe("OWNER");
    expect(resolveAppRole({}, "MEMBER")).toBe("EMPLOYEE");
    expect(resolveAppRole({}, "ADMIN")).toBeNull();
  });
  it.each([
    ["superadmin", "/platform/dashboard"],
    ["admin", "/dashboard"],
    ["manager", "/dashboard/employee"],
    ["employee", "/dashboard/employee"],
  ])("%s → %s", async (who, home) => {
    expect(landingPath(await signIn(`${who}@waivenexa.ai`), null, null)).toBe(home);
  });

  it("honours a destination the role can open, and only that", async () => {
    const employee = await signIn("employee@waivenexa.ai");
    expect(landingPath(employee, "/dashboard/teams?x=1", null)).toBe("/dashboard/teams?x=1");
    expect(landingPath(employee, "/dashboard/audit", null)).toBe("/dashboard/employee");
    expect(landingPath(employee, "https://evil.com", null)).toBe("/dashboard/employee");
  });

  it("uses the active organization's role, and falls back when the requested page isn't permitted", async () => {
    const me = await signIn("manager@waivenexa.ai");
    const own = { ...me.memberships[0]!, role: "OWNER" as const, organization: { id: "org_2", name: "Two", slug: "two" } };
    expect(landingPath({ ...me, memberships: [...me.memberships, own] }, null, "org_2")).toBe("/dashboard/admin");
    expect(landingPath({ ...me, memberships: [{ ...me.memberships[0]!, permissions: [] }] }, "/dashboard/teams", null)).toBe("/dashboard/employee");
    expect(landingPath({ ...me, memberships: [] }, "/dashboard", null)).toBe("/onboarding");
  });
});

describe("sign-in errors", () => {
  it("explains each kind of failure", async () => {
    const wrong = await signIn("admin@waivenexa.ai", "nope").catch((e: unknown) => e);
    expect(signInErrorMessage(wrong)).toBe("Incorrect email or password.");
    expect(signInErrorMessage(new ApiError(0, null))).toMatch(/can't reach the server/i);
    expect(signInErrorMessage(new ApiError(429, null))).toMatch(/too many attempts/i);
    expect(signInErrorMessage(new ApiError(500, { message: "relation users does not exist" }))).toMatch(/temporarily unavailable/i);
    expect(signInErrorMessage(new TypeError("internal detail"))).not.toMatch(/internal detail/);
  });
});

describe("api adapter", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("reports a failed profile request instead of treating the person as signed out", async () => {
    vi.stubEnv("VITE_DATA_SOURCE", "api");
    vi.resetModules();
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.endsWith("/auth/login") ? json(200, { accessToken: "t" }) : json(500, { message: "x" }))));
    const { apiAuthAdapter } = await import("@/services/auth/adapters/api");
    await expect(apiAuthAdapter.signIn({ email: "a@b.co", password: "x", rememberMe: false })).rejects.toMatchObject({ status: 500 });
  });
});

it("mock modules never export `module` (it shadows webpack's and breaks sign-in in next dev)", () => {
  const dir = resolve(__dirname, "../src/services/mock/modules");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".ts"))) {
    expect(readFileSync(resolve(dir, file), "utf8"), file).not.toMatch(/export const module\b/);
  }
});
