import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { TrialBoundary } from "@/layouts/dashboard/trial-boundary";

const state = vi.hoisted(() => ({ path: "/dashboard", get: vi.fn(), role: "OWNER" }));
vi.mock("@/config/runtime", () => ({ isMockData: false }));
vi.mock("@/shared/controllers/router", () => ({ usePathname: () => state.path }));
vi.mock("@/shared/services/hooks/use-organization", () => ({
  useOrg: () => ({ organizationId: "org", role: state.role, permissions: new Set(["billing:manage"]), api: { get: state.get } }),
}));
vi.mock("@/features/foundation/billing/services/api", () => ({ usePlans: vi.fn() }));
vi.mock("@/layouts/dashboard/pricing-admin", () => ({ PricingAdmin: () => null }));
vi.mock("@/layouts/dashboard/trial-admin", () => ({ TrialAdmin: () => <div>Trial management</div> }));

function mount(remaining: number, admin = false) {
  const serverTime = Date.UTC(2020, 0, 1);
  const end = serverTime + remaining;
  state.get.mockResolvedValue({ admin, serverTime, subscription: {
    status: "TRIAL_ACTIVE", start: new Date(end - 172800000).toISOString(), end: new Date(end).toISOString(),
    used: 4, limit: 20, requestedPlan: null,
  } });
  render(<QueryClientProvider client={new QueryClient()}>
    <TrialBoundary><p>Page content</p></TrialBoundary>
  </QueryClientProvider>);
}
afterEach(() => {
  cleanup();
  state.path = "/dashboard";
  state.role = "OWNER";
  vi.restoreAllMocks();
});

it("uses server time and the original trial period regardless of the calendar on the device", async () => {
  mount(86400000);
  expect(await screen.findByText(/24h 0m remaining/)).toBeTruthy();
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("50");
  expect(screen.getByRole("button", { name: "Upgrade Plan" })).toBeTruthy();
  expect(screen.getByText("4 of 20 operations used")).toBeTruthy();
});

it("expires without a refresh at the deadline", async () => {
  mount(500);
  await screen.findByText("Page content");
  await waitFor(() => expect(screen.getByText("Your free trial has ended.")).toBeTruthy(), { timeout: 2500 });
  expect(screen.queryByText("Page content")).toBeNull();
});

it.each(["MEMBER", "MANAGER"])("keeps account access without showing billing actions to %s", async role => {
  state.path = "/dashboard/account";
  state.role = role;
  mount(0);
  await screen.findByText("Your free trial has ended.");
  expect(screen.getByText("Page content")).toBeTruthy();
  expect(screen.queryByText("Upgrade Plan")).toBeNull();
});

it("keeps the platform administrator dashboard available", async () => {
  mount(0, true);
  await screen.findByText("Trial management");
  expect(screen.getByText("Page content")).toBeTruthy();
});
