import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";

const req = (path: string, authed = false) =>
  new NextRequest(new URL(path, "http://localhost:3000"), { headers: authed ? { cookie: "wn_authed=1" } : {} });
const location = (path: string, authed = false) => middleware(req(path, authed)).headers.get("location");

describe("route middleware", () => {
  describe("protected routes", () => {
    it("send anonymous visitors to login, preserving the destination", () => {
      expect(location("/dashboard/voice?tab=calls")).toBe("http://localhost:3000/login?next=%2Fdashboard%2Fvoice%3Ftab%3Dcalls");
      expect(location("/onboarding")).toBe("http://localhost:3000/login?next=%2Fonboarding");
    });
    it("don't add a redundant next for the dashboard home", () => {
      expect(location("/dashboard")).toBe("http://localhost:3000/login");
    });
    it("let signed-in users through", () => {
      expect(location("/dashboard", true)).toBeNull();
      expect(location("/dashboard/settings", true)).toBeNull();
      expect(location("/onboarding", true)).toBeNull();
    });
  });

  describe("guest-only routes", () => {
    it("send signed-in users to the dashboard", () => {
      expect(location("/login", true)).toBe("http://localhost:3000/dashboard");
      expect(location("/register", true)).toBe("http://localhost:3000/dashboard");
    });
    it("honour a safe next destination", () => {
      expect(location("/login?next=%2Fdashboard%2Fcrm", true)).toBe("http://localhost:3000/dashboard/crm");
    });
    it("ignore unsafe next destinations", () => {
      expect(location("/login?next=https%3A%2F%2Fevil.com", true)).toBe("http://localhost:3000/dashboard");
      expect(location("/login?next=%2F%2Fevil.com", true)).toBe("http://localhost:3000/dashboard");
    });
    it("are open to anonymous visitors", () => {
      expect(location("/login")).toBeNull();
      expect(location("/register")).toBeNull();
    });
  });

  describe("feature pages", () => {
    it("are public for anonymous visitors", () => {
      expect(location("/features/voice-ai")).toBeNull();
    });
    it("send signed-in users straight to the matching module", () => {
      expect(location("/features/voice-ai", true)).toBe("http://localhost:3000/dashboard/voice");
      expect(location("/features/knowledge-ai", true)).toBe("http://localhost:3000/dashboard/knowledge");
    });
    it("leave feature pages of modules without a dashboard yet as they are", () => {
      expect(location("/features/crm", true)).toBeNull();
      expect(location("/features/ai-agents", true)).toBeNull();
    });
    it("leave the overview and unknown slugs alone", () => {
      expect(location("/features", true)).toBeNull();
      expect(location("/features/not-a-product", true)).toBeNull();
    });
  });

  it("ignores a hint cookie with any other value", () => {
    const res = middleware(new NextRequest(new URL("/dashboard", "http://localhost:3000"), { headers: { cookie: "wn_authed=0" } }));
    expect(res.headers.get("location")).toBe("http://localhost:3000/login");
  });
});
