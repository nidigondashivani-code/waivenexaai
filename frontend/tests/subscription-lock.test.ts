import { describe, expect, it } from "vitest";
import { isAllowedWhileLocked, routes } from "@/config/routes";
import { subscriptionLockRedirect } from "@/shared/controllers/router/guards";
import { lockHeading } from "@/features/foundation/billing/models/types";

describe("subscription lock (which dashboard pages open without a usable subscription)", () => {
  it("keeps the upgrade page, billing and the account page open", () => {
    expect(isAllowedWhileLocked("/dashboard/subscription-required")).toBe(true);
    expect(isAllowedWhileLocked("/dashboard/billing")).toBe(true);
    expect(isAllowedWhileLocked("/dashboard/billing/")).toBe(true);
    expect(isAllowedWhileLocked("/Dashboard/Billing")).toBe(true);
    expect(isAllowedWhileLocked("/dashboard/account")).toBe(true);
  });

  it("locks the dashboard home and every premium section", () => {
    for (const path of [
      "/dashboard",
      "/dashboard/",
      "/dashboard/admin",
      "/dashboard/employee",
      "/dashboard/voice",
      "/dashboard/voice/agents/new",
      "/dashboard/voice/calls",
      "/dashboard/voice/analytics",
      "/dashboard/voice/workflow",
      "/dashboard/knowledge",
      "/dashboard/integrations",
      "/dashboard/users",
      "/dashboard/settings",
      "/dashboard/api-keys",
    ]) {
      expect(isAllowedWhileLocked(path), path).toBe(false);
    }
  });

  it("does not open look-alike paths", () => {
    expect(isAllowedWhileLocked("/dashboard/billing-export")).toBe(false);
    expect(isAllowedWhileLocked("/dashboard/accounting")).toBe(false);
    expect(isAllowedWhileLocked("/dashboard/voice/billing")).toBe(false);
  });

  it("never touches pages outside the dashboard (marketing, checkout return, platform admin)", () => {
    for (const path of ["/", "/features", "/login", "/subscription/success", "/subscription/cancel", "/platform/dashboard", "/admin"]) {
      expect(isAllowedWhileLocked(path), path).toBe(true);
    }
  });

  it("redirects a locked organization to the upgrade page, and only then", () => {
    expect(subscriptionLockRedirect("/dashboard/voice/agents", true)).toBe(routes.subscriptionRequired);
    expect(subscriptionLockRedirect("/dashboard", true)).toBe("/dashboard/subscription-required");
    expect(subscriptionLockRedirect("/dashboard/billing", true)).toBeNull();
    expect(subscriptionLockRedirect("/dashboard/account", true)).toBeNull();
    expect(subscriptionLockRedirect("/platform/dashboard", true)).toBeNull();
  });

  it("never redirects from the upgrade page itself (no loop)", () => {
    expect(subscriptionLockRedirect(routes.subscriptionRequired, true)).toBeNull();
  });

  it("lets everything through when the state is unknown or usable (fail open)", () => {
    expect(subscriptionLockRedirect("/dashboard/voice/agents", false)).toBeNull();
    expect(subscriptionLockRedirect("/dashboard", false)).toBeNull();
  });
});

describe("lockHeading", () => {
  it("names the trial with its length", () => {
    expect(lockHeading({ state: "EXPIRED", isTrial: true, trialDays: 2 })).toBe("Your 2-day Free Trial has ended.");
    expect(lockHeading({ state: "EXPIRED", isTrial: true })).toBe("Your 2-day Free Trial has ended.");
    expect(lockHeading({ state: "EXPIRED", isTrial: true, trialDays: 7 })).toBe("Your 7-day Free Trial has ended.");
  });
  it("is accurate for paid plans", () => {
    expect(lockHeading({ state: "EXPIRED", isTrial: false })).toBe("Your subscription has ended.");
    expect(lockHeading({ state: "CANCELLED", isTrial: false })).toBe("Your subscription has ended.");
    expect(lockHeading({ state: "PAUSED", isTrial: false })).toBe("Your subscription is paused.");
    expect(lockHeading({ state: "PAYMENT_FAILED", isTrial: false })).toBe("Your last payment failed.");
    expect(lockHeading({ state: "PAYMENT_PENDING", isTrial: false })).toBe("Your payment is pending.");
  });
});
