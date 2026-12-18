import { beforeEach, expect, it } from "vitest";
import type { DashboardOverview } from "@/features/dashboard/models/types";
import type { Organization } from "@/services/api/types";
import { call, ORG, signInAs } from "./helpers";

beforeEach(() => signInAs("superadmin"));

it("summarises the demo organization", async () => {
  const o = await call<DashboardOverview>("GET", `${ORG}/dashboard/overview`);
  expect(o.organization.planName).toBe("Business");
  expect(o.people!.active).toBeGreaterThan(3);
  expect(o.departments!.total).toBeGreaterThan(0);
  expect(o.recentActivity).toHaveLength(10);
  expect(o.security!.checks.reduce((t, c) => t + c.earned, 0)).toBeCloseTo(o.security!.score, -1);
});

it("works for an organization created a moment ago, without another organization's data", async () => {
  const org = await call<Organization>("POST", "/organizations", { name: "Fresh Co", slug: "fresh-co" });
  const o = await call<DashboardOverview>("GET", `/organizations/${org.id}/dashboard/overview`);
  expect(o.organization).toMatchObject({ name: "Fresh Co", planName: "Free" });
  expect(o.people).toMatchObject({ active: 1, invited: 0, seatLimit: 3 });
  expect(o.departments!.total).toBe(0);
  expect(o.usage!.aiCredits).toBe(0);
  expect(o.recentActivity!.filter((a) => a.scope === "organization")).toEqual([]);
});

it("leaves out sections the caller can't read", async () => {
  signInAs("employee");
  const o = await call<DashboardOverview>("GET", `${ORG}/dashboard/overview`);
  expect(o.departments).toBeDefined();
  for (const section of ["subscription", "usage", "security", "recentActivity", "apiUsage"] as const) expect(o[section]).toBeUndefined();
});
