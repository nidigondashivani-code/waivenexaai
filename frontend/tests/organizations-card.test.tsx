import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Membership, Role } from "@/services/api/types";

const session = vi.hoisted(() => ({ user: { appRole: null as string | null } }));
vi.mock("@/shared/controllers/router/navigation", () => ({ usePathname: () => "/dashboard/organization", useRouter: () => ({}) }));
vi.mock("@/controllers/providers/auth-provider", () => ({ useAuth: () => session }));
import { OrganizationProvider } from "@/services/contexts/organization-context";
import { OrganizationsCard, useManagesOrganizations } from "@/features/organization/views/components/organizations-card";

const membership = (id: string, role: Role) =>
  ({ id: `m-${id}`, role, permissions: [], organization: { id, name: id, slug: id }, createdAt: "" }) as Membership;

function Probe() {
  return useManagesOrganizations() ? <OrganizationsCard /> : <p>not shown</p>;
}
const show = (memberships: Membership[], appRole: string | null) => {
  session.user = { appRole };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <OrganizationProvider memberships={memberships}>
        <Probe />
      </OrganizationProvider>
    </QueryClientProvider>,
  );
};

beforeEach(() => localStorage.clear());
afterEach(cleanup);

it("lists every organization and opens another one", async () => {
  show([membership("acme", "OWNER"), membership("globex", "OWNER")], "SUPER_ADMIN");
  const [acme, globex] = screen.getAllByRole("listitem");
  expect(within(acme!).getByText("Current")).toBeTruthy();
  await userEvent.click(within(globex!).getByRole("button", { name: "Open globex" }));
  expect(within(globex!).getByText("Current")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Open acme" })).toBeTruthy();
});

it.each(["ADMIN", "MANAGER", "MEMBER"] as const)("is not shown to a %s", (role) => {
  show([membership("acme", role)], null);
  expect(screen.getByText("not shown")).toBeTruthy();
});
