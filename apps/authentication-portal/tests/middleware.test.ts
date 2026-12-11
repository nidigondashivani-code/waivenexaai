import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";

const req = (path: string, authed = false) =>
  new NextRequest(new URL(path, "http://localhost:3000"), { headers: authed ? { cookie: "wn_authed=1" } : {} });

describe("route middleware", () => {
  it("redirects anonymous users from protected routes to login with next", () => {
    const res = middleware(req("/onboarding/workspace?org=1"));
    expect(res.headers.get("location")).toBe("http://localhost:3000/login?next=%2Fonboarding%2Fworkspace%3Forg%3D1");
  });
  it("lets signed-in users through to protected routes", () => {
    expect(middleware(req("/account", true)).headers.get("location")).toBeNull();
  });
  it("keeps signed-in users off login/register", () => {
    expect(middleware(req("/login", true)).headers.get("location")).toBe("http://localhost:3000/account");
  });
  it("lets anonymous users see login", () => {
    expect(middleware(req("/login")).headers.get("location")).toBeNull();
  });
});
