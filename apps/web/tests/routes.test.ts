import { describe, expect, it } from "vitest";
import { breadcrumbFor, dashboardNav, isNavItemActive, isOrganizationSection, visibleNav } from "@/config/navigation";
import { dashboardPathForFeature, featurePath, modulePath, moduleForPath, modules } from "@/config/modules";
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
  it("maps every feature page to its dashboard module", () => {
    for (const m of modules) {
      expect(dashboardPathForFeature(featurePath(m))).toBe(modulePath(m.id));
      expect(moduleForPath(`${modulePath(m.id)}/anything`)?.id).toBe(m.id);
    }
    expect(dashboardPathForFeature("/pricing")).toBeNull();
  });
  it("keeps business modules out of the Foundation sidebar", () => {
    const hrefs = dashboardNav.flatMap((s) => s.items.map((i) => i.href));
    for (const m of modules) expect(hrefs).not.toContain(modulePath(m.id));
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
    expect(breadcrumbFor("/dashboard/voice")).toEqual([{ label: "Dashboard", href: "/dashboard" }, { label: "Voice Platform" }]);
    expect(breadcrumbFor("/dashboard/voice/library")).toEqual([
      { label: "Voice Platform", href: "/dashboard/voice" },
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
    ]);
  });
});

describe("sidebar per dashboard", () => {
  const all = new Set(dashboardNav.flatMap((s) => s.items.flatMap((i) => i.permission ?? [])));
  const labels = (role?: Parameters<typeof visibleNav>[1]) => visibleNav(all, role).flatMap((s) => s.items.map((i) => i.label));
  const everything = dashboardNav.flatMap((s) => s.items.map((i) => i.label));

  it("is shorter for organization admins only", () => {
    const removed = ["Roles", "Integrations", "Notifications", "Storage", "Security"];
    expect(labels("ORG_ADMIN")).toEqual(everything.filter((l) => !removed.includes(l)));
    for (const role of ["SUPER_ADMIN", "MANAGER", "EMPLOYEE", "VIEWER"] as const) expect(labels(role)).toEqual(everything);
  });
  it("never shows an empty section", () => {
    const sections = visibleNav(new Set(["storage:read", "integration:read"]), "ORG_ADMIN");
    expect(sections.map((s) => s.id)).toEqual(["overview"]);
  });
  it("knows the Organization pages", () => {
    expect(isOrganizationSection("/dashboard/users")).toBe(true);
    expect(isOrganizationSection("/dashboard")).toBe(false);
    expect(isOrganizationSection("/dashboard/roles")).toBe(false);
  });
});
