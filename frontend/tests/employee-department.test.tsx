import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { CreateUserDrawer } from "@/features/organization/users/views/components/user-forms";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/shared", async (original) => ({
  ...await original<typeof import("@/shared")>(),
  useCan: (permission: string) => permission.startsWith("department:"),
  useOrg: () => ({ organizationId: "org", role: "OWNER", api }),
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

function openDrawer() {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><CreateUserDrawer open onOpenChange={vi.fn()} /></QueryClientProvider>);
  return userEvent.setup();
}

const sales = { id: "00000000-0000-4000-8000-000000000001", name: "Sales" };
const populated = { items: [sales], total: 1 };

it("submits the selected department ID from the employee drawer", async () => {
  api.get.mockResolvedValue(populated);
  api.post.mockResolvedValue({ name: "Sam Lee" });
  const user = openDrawer();
  await user.type(screen.getByLabelText(/Email/), "sam@example.com");
  await user.type(screen.getByLabelText(/First name/), "Sam");
  await user.type(screen.getByLabelText(/Last name/), "Lee");
  await user.type(screen.getByLabelText(/^Initial password/i), "TestOnly!8394xy");
  await user.selectOptions(screen.getByLabelText("Department"), await screen.findByRole("option", { name: "Sales" }));
  await user.click(screen.getByRole("button", { name: "Create user" }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/users", expect.objectContaining({ departmentId: sales.id, role: "MEMBER" })));
});

it("reloads departments after setup without closing the drawer", async () => {
  api.get.mockResolvedValue({ items: [], total: 0 });
  api.post.mockResolvedValue(sales);
  const user = openDrawer();
  const setup = await screen.findByRole("button", { name: /Add Sales/ });
  api.get.mockResolvedValue(populated);
  await user.click(setup);
  await user.selectOptions(screen.getByLabelText("Department"), await screen.findByRole("option", { name: "Sales" }));
  expect((screen.getByLabelText("Department") as HTMLSelectElement).value).toBe(sales.id);
});

it("lets the owner retry a failed department list", async () => {
  api.get.mockRejectedValue(new Error("Unavailable"));
  const user = openDrawer();
  const retry = await screen.findByRole("button", { name: "Retry loading departments" });
  api.get.mockResolvedValue(populated);
  await user.click(retry);
  expect(await screen.findByRole("option", { name: "Sales" })).toBeDefined();
});
