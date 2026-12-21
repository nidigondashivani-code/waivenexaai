import { describe, expect, it, beforeEach } from "vitest";
import type { MeResponse } from "@/services/api/types";
import { call, failure, signInAs } from "./helpers";

describe("mock auth", () => {
  beforeEach(() => signInAs("admin"));

  it("returns the signed-in profile and memberships", async () => {
    const me = await call<MeResponse>("GET", "/auth/me");
    expect(me.user.email).toBe("admin@waivenexa.ai");
    expect(me.memberships[0]?.role).toBe("ADMIN");
    expect(me.memberships[0]?.permissions).not.toContain("member:invite");
    expect(me.memberships[0]?.permissions).not.toContain("billing:manage");
  });

  it("rejects wrong passwords and signs out", async () => {
    const err = await failure(call("POST", "/auth/login", { email: "admin@waivenexa.ai", password: "nope" }));
    expect(err.code).toBe("INVALID_CREDENTIALS");
    await call("POST", "/auth/logout");
    expect((await failure(call("GET", "/auth/me"))).status).toBe(401);
  });

  it("gives employees member permissions only", async () => {
    signInAs("employee");
    const me = await call<MeResponse>("GET", "/auth/me");
    expect(me.memberships[0]?.role).toBe("MEMBER");
    expect(me.memberships[0]?.permissions).not.toContain("audit:read");
  });

  it("serves reference data and unknown routes 404", async () => {
    expect((await call<unknown[]>("GET", "/reference/currencies")).length).toBeGreaterThan(10);
    expect((await failure(call("GET", "/nope"))).status).toBe(404);
  });
});
