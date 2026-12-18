import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Membership, MeResponse } from "@/services/api/types";

const adapter = vi.hoisted(() => ({
  kind: "api" as const,
  restore: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(async () => {}),
  establish: vi.fn(),
  loadProfile: vi.fn(),
  onSessionEnded: vi.fn((_listener: () => void) => () => {}),
}));
vi.mock("@/services/auth/adapters", () => ({ authAdapter: adapter }));
vi.mock("@/shared/controllers/router/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
}));
import { OrganizationProvider, useActiveOrganization } from "@/services/contexts/organization-context";
import { AuthProvider, useAuth } from "@/controllers/providers/auth-provider";

const me = (id: string) => ({ user: { id, email: `${id}@example.com`, name: id }, memberships: [] }) as unknown as MeResponse;
const membership = (id: string) =>
  ({ id: `m-${id}`, role: "ADMIN", permissions: [], organization: { id, name: id, slug: id }, createdAt: "" }) as Membership;

let client: QueryClient;
let auth: ReturnType<typeof useAuth>;
let org: ReturnType<typeof useActiveOrganization>;

beforeEach(() => {
  localStorage.clear();
  client = new QueryClient();
  adapter.restore.mockResolvedValue(me("asha"));
});
afterEach(cleanup);

function AuthProbe() {
  auth = useAuth();
  return <p>{auth.user?.id ?? auth.status}</p>;
}

async function signedIn() {
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    </QueryClientProvider>,
  );
  await screen.findByText("asha");
  client.setQueryData(["org-a", "users"], ["secret"]);
}

it("drops cached data on sign-out", async () => {
  await signedIn();
  await act(() => auth.logout());
  expect(client.getQueryCache().getAll()).toHaveLength(0);
});

it("drops cached data when the provider ends the session", async () => {
  await signedIn();
  act(() => adapter.onSessionEnded.mock.lastCall![0]());
  expect(client.getQueryCache().getAll()).toHaveLength(0);
});

it("drops cached data when someone else signs in, and keeps it when the same person reloads", async () => {
  await signedIn();
  adapter.loadProfile.mockResolvedValue(me("asha"));
  await act(() => auth.reload());
  expect(client.getQueryData(["org-a", "users"])).toEqual(["secret"]);
  adapter.signIn.mockResolvedValue({ status: "signed-in", me: me("ben") });
  await act(() => auth.signIn({ email: "ben@example.com", password: "x", rememberMe: false }));
  expect(client.getQueryCache().getAll()).toHaveLength(0);
});

it("drops the previous organization's data on a switch, and only that", async () => {
  const load = vi.fn(async (id: string) => `data of ${id}`);
  function Probe() {
    org = useActiveOrganization();
    const id = org.active.organization.id;
    const { data } = useQuery({ queryKey: [id, "users"], queryFn: () => load(id) });
    return <p>{data ?? "loading"}</p>;
  }
  render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <OrganizationProvider memberships={[membership("org-a"), membership("org-b")]}>
          <Probe />
        </OrganizationProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
  await screen.findByText("data of org-a");
  client.setQueryData(["reference", "countries"], ["IN"]);
  act(() => org.switchTo("org-b"));
  expect(screen.queryByText("data of org-a")).toBeNull();
  await screen.findByText("data of org-b");
  await waitFor(() => expect(client.getQueryCache().findAll({ queryKey: ["org-a"] })).toHaveLength(0));
  expect(client.getQueryData(["reference", "countries"])).toEqual(["IN"]);
  expect(load).toHaveBeenCalledTimes(2);
});
