import { describe, expect, it } from "vitest";
import { breadcrumbFor, dashboardNav, isNavItemActive } from "@/config/navigation";
import { dashboardPathForFeature, featurePath, liveModules, modulePath, moduleForPath, modules } from "@/config/modules";
import { isMarketingPath, isProtectedPath, loginUrl, safeNext } from "@/config/routes";

describe("safeNext (open-redirect guard)", () => {
  it("accepts same-origin relative paths", () => {
    expect(safeNext("/dashboard/crm?tab=1")).toBe("/dashboard/crm?tab=1");
  });
  it("rejects absolute and protocol-relative URLs", () => {
    expect(safeNext("https://evil.com")).toBe("/dashboard");
    expect(safeNext("//evil.com")).toBe("/dashboard");
    expect(safeNext("/\\evil.com")).toBe("/dashboard");
  });
  it("never returns a guest-only page (which would bounce straight back)", () => {
    expect(safeNext("/login?next=/x")).toBe("/dashboard");
    expect(safeNext("/register")).toBe("/dashboard");
    expect(safeNext("/login/?next=/dashboard")).toBe("/dashboard");
    expect(safeNext("/dashboard/../register")).toBe("/dashboard");
    expect(safeNext("/a/..//example.com")).toBe("/dashboard");
    expect(safeNext("/dashboard/users?page=2#team")).toBe("/dashboard/users?page=2#team");
  });
  it("uses the fallback when empty", () => {
    expect(safeNext(null, "/x")).toBe("/x");
  });
});

describe("route classification", () => {
  it("protects the dashboard and onboarding only", () => {
    expect(isProtectedPath("/dashboard")).toBe(true);
    expect(isProtectedPath("/dashboard/voice")).toBe(true);
    expect(isProtectedPath("/onboarding")).toBe(true);
    expect(isProtectedPath("/dashboards")).toBe(false);
    expect(isProtectedPath("/features/voice-ai")).toBe(false);
  });
  it("treats home and feature pages as marketing", () => {
    expect(isMarketingPath("/")).toBe(true);
    expect(isMarketingPath("/features/crm")).toBe(true);
    expect(isMarketingPath("/login")).toBe(false);
  });
  it("builds login URLs with the destination", () => {
    expect(loginUrl("/dashboard/voice")).toBe("/login?next=%2Fdashboard%2Fvoice");
    expect(loginUrl()).toBe("/login");
  });
});

describe("module registry", () => {
  it("has unique ids and slugs", () => {
    expect(new Set(modules.map((m) => m.id)).size).toBe(modules.length);
    expect(new Set(modules.map((m) => m.slug)).size).toBe(modules.length);
  });
  it("maps feature pages to the dashboard of modules that have one, and no others", () => {
    for (const m of modules) {
      expect(dashboardPathForFeature(featurePath(m))).toBe(modulePath(m.id));
      if (m.dashboardPath) expect(moduleForPath(`${m.dashboardPath}/anything`)?.id).toBe(m.id);
    }
    expect(liveModules().map((m) => m.id).sort()).toEqual(["knowledge", "voice"]);
    expect(dashboardPathForFeature("/pricing")).toBeNull();
  });
  it("keeps business modules out of the Foundation sidebar", () => {
    const hrefs = dashboardNav.flatMap((s) => s.items.map((i) => i.href));
    for (const m of liveModules()) expect(hrefs).not.toContain(m.dashboardPath);
  });
});

describe("dashboard navigation", () => {
  const home = dashboardNav[0]!.items[0]!;
  it("matches Home exactly and modules by prefix", () => {
    expect(isNavItemActive(home, "/dashboard")).toBe(true);
    expect(isNavItemActive(home, "/dashboard/voice")).toBe(false);
  });
  it("builds breadcrumbs", () => {
    expect(breadcrumbFor("/dashboard")).toEqual([{ label: "Dashboard" }]);
    expect(breadcrumbFor("/dashboard/voice")).toEqual([{ label: "Dashboard", href: "/dashboard" }, { label: "Voice Studio" }]);
    expect(breadcrumbFor("/dashboard/voice/library")).toEqual([
      { label: "Voice Studio", href: "/dashboard/voice" },
      { label: "Voice Library" },
    ]);
    expect(breadcrumbFor("/dashboard/voice/agents/new").at(-1)).toEqual({ label: "New" });
    expect(breadcrumbFor("/dashboard/settings")).toEqual([{ label: "Dashboard", href: "/dashboard" }, { label: "Settings" }]);
  });
});

describe("foundation sidebar", () => {
  it("lists the Foundation modules in the agreed order", async () => {
    const { dashboardNav } = await import("@/config/navigation");
    expect(dashboardNav.flatMap((s) => s.items.map((i) => i.label))).toEqual([
      "Dashboard",
      "Organization",
      "Workspace",
      "Users",
      "Departments",
      "Teams",
      "Roles",
      "Permissions",
      "API Keys",
      "Integrations",
      "Notifications",
      "Activity Logs",
      "Audit Logs",
      "Storage",
      "Billing",
      "Security",
      "Developer",
      "Settings",
      "Landing Page CMS",
    ]);
  });
});
