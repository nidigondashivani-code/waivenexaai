import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { ApiError } from "@/services/api/client";

const router = { replace: vi.fn(), push: vi.fn() };
vi.mock("@/shared/controllers/router/navigation", () => ({ useRouter: () => router }));
const register = vi.hoisted(() => vi.fn());
vi.mock("@/services/api/auth", () => ({
  authApi: { register, oauthProviders: async () => ({ providers: [] }), passwordStrength: () => new Promise(() => {}) },
}));
import RegisterPage from "@/modules/authentication/pages/RegisterPage";

const PASSWORD = "Str0ng-Passphrase!";
const draft = () => sessionStorage.getItem("wn_onboarding_draft");

beforeEach(() => {
  register.mockReset();
  router.push.mockReset();
  sessionStorage.clear();
  // jsdom has no layout; the Radix checkbox measures itself.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(cleanup);

async function submit(confirmation = PASSWORD) {
  render(<RegisterPage />, { wrapper: MemoryRouter });
  const user = userEvent.setup();
  fireEvent.change(screen.getByLabelText(/^Organization Name/), { target: { value: " Acme Inc " } });
  fireEvent.change(screen.getByLabelText(/^Full Name/), { target: { value: "Asha Rao" } });
  fireEvent.change(screen.getByLabelText(/^Work Email/), { target: { value: "Founder@Example.com" } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: PASSWORD } });
  fireEvent.change(screen.getByLabelText(/^Confirm Password/), { target: { value: confirmation } });
  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: "Create Workspace" }));
}

it("sends the API only the fields it accepts and hands the organization to the setup wizard", async () => {
  register.mockResolvedValue({});
  await submit();
  await waitFor(() => expect(router.push).toHaveBeenCalledWith("/verify-email?email=founder%40example.com"));
  expect(register).toHaveBeenCalledWith({ name: "Asha Rao", email: "founder@example.com", password: PASSWORD });
  expect(JSON.parse(draft()!).organization.name).toBe("Acme Inc");
});

it("does not submit when the passwords differ", async () => {
  await submit("something else");
  await screen.findByText("Passwords don't match.");
  expect(register).not.toHaveBeenCalled();
});

it("keeps no organization when the sign-up is rejected", async () => {
  register.mockRejectedValue(new ApiError(409, { code: "EMAIL_TAKEN", message: "Taken" } as never));
  await submit();
  await screen.findByText(/already exists/);
  expect(draft()).toBeNull();
  expect(router.push).not.toHaveBeenCalled();
});
