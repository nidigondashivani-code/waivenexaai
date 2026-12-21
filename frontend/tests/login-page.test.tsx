import { fireEvent, cleanup, render, screen, waitFor } from "@testing-library/react";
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
const toastError = vi.hoisted(() => vi.fn());
vi.mock("@wavenexa/ui", async (importOriginal) => {
  const ui = await importOriginal<typeof import("@wavenexa/ui")>();
  return { ...ui, toast: Object.assign(vi.fn(), { ...ui.toast, error: toastError, success: vi.fn() }) };
});
const oauthProviders = vi.hoisted(() => vi.fn(async () => ({ providers: [] as string[] })));
vi.mock("@/services/api/auth", () => ({ authApi: { oauthProviders, resendOtp: vi.fn() } }));
import { LoginPanel } from "@/modules/authentication/components/LoginForm";
const LoginPage = () => <LoginPanel />;

beforeEach(() => {
  signIn.mockReset();
  // jsdom has no layout; the Radix checkbox measures itself.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(cleanup);

async function fill() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Email Address"), "Asha@Example.com");
  await user.type(screen.getByLabelText("Password"), "s3cret-Pass");
  return user;
}

it("clears both fields and masks the password after a failed sign-in", async () => {
  signIn.mockRejectedValue(new ApiError(0, null));
  render(<LoginPage />, { wrapper: MemoryRouter });
  const user = await fill();
  await user.click(screen.getByRole("button", { name: "Sign In" }));
  await waitFor(() => expect(toastError).toHaveBeenCalledWith(expect.stringMatching(/can't reach the server/i)));
  const password = screen.getByLabelText<HTMLInputElement>("Password");
  expect(password.value).toBe("");
  expect(screen.getByLabelText<HTMLInputElement>("Email Address").value).toBe("");
  expect(password.type).toBe("password");
  expect(password.autocomplete).toBe("new-password");
});

it("sends one request however often the form is submitted", async () => {
  signIn.mockReturnValue(new Promise(() => {}));
  render(<LoginPage />, { wrapper: MemoryRouter });
  const user = await fill();
  await user.keyboard("{Enter}{Enter}");
  await waitFor(() => expect(signIn).toHaveBeenCalledTimes(1));
  expect(signIn).toHaveBeenCalledWith({ email: "asha@example.com", password: "s3cret-Pass", rememberMe: false });
});

it("shows no demo accounts or operational claims", () => {
  const { container } = render(<LoginPage />, { wrapper: MemoryRouter });
  expect(container.textContent).not.toMatch(/demo|operational|teams/i);
});

it("offers only Google for social sign-in", () => {
  render(<LoginPage />, { wrapper: MemoryRouter });
  expect(screen.getByRole("button", { name: "Continue with Google" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Continue with Microsoft" })).toBeNull();
  expect(screen.queryByRole("button", { name: /GitHub/ })).toBeNull();
});

it("re-checks the API and explains when a provider isn't configured, without moving the card", async () => {
  render(<LoginPage />, { wrapper: MemoryRouter });
  const user = userEvent.setup();
  toastError.mockClear();
  const calls = oauthProviders.mock.calls.length;
  await user.click(screen.getByRole("button", { name: `Continue with Google` }));
  await waitFor(() => expect(toastError).toHaveBeenCalledWith(`Google sign-in is not available`, expect.anything()));
  expect(oauthProviders.mock.calls.length).toBeGreaterThan(calls);
  expect(screen.queryByRole("status")).toBeNull();
});

it("starts empty and clears both fields on history restore", async () => {
  render(<LoginPage />, { wrapper: MemoryRouter });
  function checkBlank() {
    for (const label of ["Email Address", "Password"]) {
      const input = screen.getByLabelText<HTMLInputElement>(label);
      expect(input.value).toBe("");
      expect(input.readOnly).toBe(true);
    }
  }
  checkBlank();
  await fill();
  fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
  checkBlank();
});

it("focuses the first error and revalidates without sending invalid credentials", () => {
  render(<LoginPage />, { wrapper: MemoryRouter });
  const email = screen.getByLabelText("Email Address");
  fireEvent.submit(email.closest("form")!);
  expect(document.activeElement).toBe(email);
  expect(screen.getByText("Password is required.")).toBeTruthy();
  fireEvent.change(email, { target: { value: "bad" } });
  expect(screen.getByText("Please enter a valid email address.")).toBeTruthy();
  fireEvent.change(email, { target: { value: "a@example.com" } });
  expect(email.hasAttribute("aria-invalid")).toBe(false);
  expect(signIn).not.toHaveBeenCalled();
});

it("shows a generic credential error until either credential changes", async () => {
  signIn.mockRejectedValue(new ApiError(401, { code: "INVALID_CREDENTIALS", message: "private detail" } as never));
  render(<LoginPage />, { wrapper: MemoryRouter });
  const user = await fill();
  await user.keyboard("{Enter}");
  await screen.findByText("Invalid email address or password.");
  expect(screen.queryByText("private detail")).toBeNull();
  fireEvent.change(screen.getByLabelText("Email Address"), { target: { value: "b@example.com" } });
  expect(screen.getByLabelText("Password").hasAttribute("aria-invalid")).toBe(false);
});
