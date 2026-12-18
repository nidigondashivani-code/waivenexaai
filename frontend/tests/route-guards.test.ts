import { describe, expect, it } from "vitest";
import { hasSessionHintCookie, legacyRedirect, routeRedirect } from "@/shared/controllers/router/guards";

/** Where the guard sends a request for `url` (null = render it), signed in via the hint cookie or not. */
const location = (url: string, authed = false) => {
  const { pathname, search } = new URL(url, "http://localhost:3000");
  return routeRedirect(pathname, search, authed);
};

describe("route guards", () => {
  describe("protected routes", () => {
    it("send anonymous visitors to login, preserving the destination", () => {
      expect(location("/dashboard/voice?tab=calls")).toBe("/login?next=%2Fdashboard%2Fvoice%3Ftab%3Dcalls");
      expect(location("/onboarding")).toBe("/login?next=%2Fonboarding");
    });
    it("don't add a redundant next for the dashboard home", () => {
      expect(location("/dashboard")).toBe("/login");
    });
    it("let signed-in users through", () => {
      expect(location("/dashboard", true)).toBeNull();
      expect(location("/dashboard/settings", true)).toBeNull();
      expect(location("/onboarding", true)).toBeNull();
    });
  });

  describe("guest-only routes", () => {
    it("send signed-in users to the dashboard", () => {
      expect(location("/login", true)).toBe("/dashboard");
      expect(location("/register", true)).toBe("/dashboard");
    });
    it("honour a safe next destination", () => {
      expect(location("/login?next=%2Fdashboard%2Fcrm", true)).toBe("/dashboard/crm");
    });
    it("ignore unsafe next destinations", () => {
      expect(location("/login?next=https%3A%2F%2Fevil.com", true)).toBe("/dashboard");
      expect(location("/login?next=%2F%2Fevil.com", true)).toBe("/dashboard");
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
      expect(location("/features/voice-ai", true)).toBe("/dashboard/voice");
      expect(location("/features/knowledge-ai", true)).toBe("/dashboard/knowledge");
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
    expect(hasSessionHintCookie("wn_authed=0")).toBe(false);
    expect(hasSessionHintCookie("other=1; wn_authed=1")).toBe(true);
    expect(hasSessionHintCookie("xwn_authed=1")).toBe(false);
    expect(location("/dashboard", hasSessionHintCookie("wn_authed=0"))).toBe("/login");
  });

  it("drops a trailing slash before applying the rules", () => {
    expect(location("/login/")).toBe("/login");
    expect(location("/dashboard/users/")).toBe("/login?next=%2Fdashboard%2Fusers");
    expect(location("/dashboard/users/", true)).toBe("/dashboard/users");
  });
});

describe("old URLs", () => {
  it("move the auth portal's pages, keeping the query", () => {
    expect(legacyRedirect("/account")).toBe("/dashboard/account");
    expect(legacyRedirect("/onboarding/organization", "?new=1")).toBe("/onboarding?new=1");
    expect(legacyRedirect("/onboarding/workspace")).toBe("/onboarding");
  });
  it("send dashboards of modules that aren't built yet to their feature page", () => {
    expect(legacyRedirect("/dashboard/agents")).toBe("/features/ai-agents");
    expect(legacyRedirect("/dashboard/whatsapp/inbox")).toBe("/features/whatsapp-ai");
    expect(legacyRedirect("/dashboard/crm")).toBe("/features/crm");
    expect(legacyRedirect("/dashboard/analytics/x/y")).toBe("/features/analytics");
    expect(legacyRedirect("/dashboard/workflows")).toBe("/features/workflow-automation");
  });
  it("leave built modules and other pages alone", () => {
    expect(legacyRedirect("/dashboard/voice")).toBeNull();
    expect(legacyRedirect("/dashboard/knowledge/bases")).toBeNull();
    expect(legacyRedirect("/dashboard/agentsx")).toBeNull();
  });
  it("apply before the session rules, like the server redirects did", () => {
    // Anonymous: the old dashboard URL becomes the (public) feature page.
    expect(location("/dashboard/crm")).toBe("/features/crm");
    // Signed in: /account → /dashboard/account, which is then allowed.
    expect(location("/account", true)).toBe("/dashboard/account");
    // Anonymous: /account → /dashboard/account → sign in first.
    expect(location("/account")).toBe("/login?next=%2Fdashboard%2Faccount");
  });
});
