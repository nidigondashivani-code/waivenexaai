import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { ApiError } from "@/services/api/client";

const signIn = vi.fn();
const replace = vi.fn();
const router = { replace, push: vi.fn() };
const params = new URLSearchParams();
vi.mock("@/shared/controllers/router/navigation", () => ({ useRouter: () => router, useSearchParams: () => params }));
vi.mock("@/controllers/providers/auth-provider", () => ({
  useAuth: () => ({ status: "unauthenticated", user: null, memberships: [], signIn, establish: vi.fn(), routeAfterAuth: () => "/dashboard" }),
}));
import LoginPage from "@/modules/authentication/pages/LoginPage";

beforeEach(() => {
  signIn.mockReset();
  // jsdom has no layout; the Radix checkbox measures itself.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(cleanup);

async function fill() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Email"), "Asha@Example.com");
  await user.type(screen.getByLabelText("Password"), "s3cret-Pass");
  return user;
}

it("keeps the password masked and intact after a failed sign-in", async () => {
  signIn.mockRejectedValue(new ApiError(0, null));
  render(<LoginPage />, { wrapper: MemoryRouter });
  const user = await fill();
  await user.click(screen.getByRole("button", { name: "Sign In" }));
  await screen.findByText(/can't reach the server/i);
  const password = screen.getByLabelText<HTMLInputElement>("Password");
  expect(password.value).toBe("s3cret-Pass");
  expect(password.type).toBe("password");
  expect(password.autocomplete).toBe("current-password");
});

it("sends one request however often the form is submitted", async () => {
  signIn.mockReturnValue(new Promise(() => {}));
  render(<LoginPage />, { wrapper: MemoryRouter });
  const user = await fill();
  await user.keyboard("{Enter}{Enter}");
  await waitFor(() => expect(signIn).toHaveBeenCalledTimes(1));
  expect(signIn).toHaveBeenCalledWith({ email: "asha@example.com", password: "s3cret-Pass", rememberMe: true });
});

it("shows no demo accounts or operational claims", () => {
  const { container } = render(<LoginPage />, { wrapper: MemoryRouter });
  expect(container.textContent).not.toMatch(/demo|operational|teams/i);
});

it("offers the social buttons as placeholders when no provider is configured", async () => {
  render(<LoginPage />, { wrapper: MemoryRouter });
  const user = userEvent.setup();
  for (const name of ["Google", "Microsoft", "GitHub"]) {
    await user.click(screen.getByRole("button", { name: `Continue with ${name}` }));
    expect(screen.getByRole("status").textContent).toContain(`${name} sign-in isn't available yet`);
  }
});
