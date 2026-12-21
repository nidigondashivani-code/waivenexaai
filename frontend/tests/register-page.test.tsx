import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { ApiError } from "@/services/api/client";

const router = { replace: vi.fn(), push: vi.fn() };
vi.mock("@/shared/controllers/router/navigation", () => ({ useRouter: () => router }));
const establish = vi.fn(async () => ({ user: {}, memberships: [] }));
vi.mock("@/controllers/providers/auth-provider", () => ({
  useAuth: () => ({ establish, routeAfterAuth: () => "/onboarding" }),
}));
const register = vi.hoisted(() => vi.fn());
const verifyEmail = vi.hoisted(() => vi.fn());
const resendOtp = vi.hoisted(() => vi.fn());
vi.mock("@/services/api/auth", () => ({
  authApi: { register, verifyEmail, resendOtp, oauthProviders: async () => ({ providers: [] }) },
}));
import { RegisterPanel } from "@/modules/authentication/components/RegisterForm";

const PASSWORD = "Str0ng-Passphrase!";
const OTP = { expiresInSeconds: 300, resendAvailableInSeconds: 60 };
const field = (label: RegExp) => screen.getByLabelText<HTMLInputElement>(label, { selector: "input" });
const type = (label: RegExp, value: string) => fireEvent.change(field(label), { target: { value } });

beforeEach(() => {
  register.mockReset();
  verifyEmail.mockReset();
  router.replace.mockClear();
  // jsdom has no layout; the Radix checkbox measures itself.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(cleanup);

function renderForm() {
  render(<RegisterPanel autoFocus={false} />, { wrapper: MemoryRouter });
  return userEvent.setup();
}

function fillValid() {
  type(/^Full Name/, "Asha Rao");
  type(/^Email Address/, "Founder@Example.com");
  type(/^Password/, PASSWORD);
  type(/^Confirm Password/, PASSWORD);
}

const createAccount = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: "Create Account" }));

it("has exactly four fields and no organization, strength meter or checklist", () => {
  renderForm();
  expect(screen.getAllByRole("textbox").length + document.querySelectorAll('input[type="password"]').length).toBe(4);
  expect(screen.queryByLabelText(/Organization/)).toBeNull();
  expect(screen.queryByText(/Strength|Minimum 8 characters|One uppercase/)).toBeNull();
  // Both password fields keep their show/hide toggle.
  expect(screen.getAllByRole("button", { name: /show password/i })).toHaveLength(2);
});

it("shows nothing while typing before the first attempt", () => {
  renderForm();
  type(/^Password/, "a");
  type(/^Email Address/, "nope");
  expect(screen.queryAllByRole("alert").map((a) => a.textContent).join("")).toBe("");
  expect(field(/^Password/).getAttribute("aria-invalid")).toBeNull();
});

it("validates every field at once on submit, marks them invalid and calls no API", async () => {
  const user = renderForm();
  await createAccount(user);
  for (const message of ["Full name is required.", "Email address is required.", "Password is required.", "Please confirm your password."]) {
    expect(await screen.findByText(message)).toBeTruthy();
  }
  for (const label of [/^Full Name/, /^Email Address/, /^Password/, /^Confirm Password/]) {
    expect(field(label).getAttribute("aria-invalid")).toBe("true");
  }
  expect(register).not.toHaveBeenCalled();
});

it("re-checks fields as they are corrected after the first attempt", async () => {
  const user = renderForm();
  await createAccount(user);
  type(/^Password/, "abc");
  expect(await screen.findByText("Password must contain at least 8 characters.")).toBeTruthy();
  type(/^Password/, "abcdefgh");
  expect(await screen.findByText("Password must contain at least one uppercase letter.")).toBeTruthy();
  type(/^Password/, "Abcdefg1!");
  await waitFor(() => expect(screen.queryByText(/^Password must/)).toBeNull());
  type(/^Confirm Password/, "Abcdefg1?");
  expect(await screen.findByText("Passwords do not match.")).toBeTruthy();
  type(/^Email Address/, "bad");
  expect(await screen.findByText("Please enter a valid email address.")).toBeTruthy();
});

it("sends only the accepted fields once, then moves to the code step", async () => {
  let resolve!: (v: unknown) => void;
  register.mockReturnValue(new Promise((r) => (resolve = r)));
  const user = renderForm();
  fillValid();
  await createAccount(user);
  await user.keyboard("{Enter}");
  expect(register).toHaveBeenCalledTimes(1);
  expect(register).toHaveBeenCalledWith({ name: "Asha Rao", email: "founder@example.com", password: PASSWORD, confirmPassword: PASSWORD, terms: true });
  resolve({ verificationRequired: true, otp: OTP });
  await screen.findByRole("heading", { name: "Verify Your Email" });
  expect(screen.getByText("f*****r@example.com")).toBeTruthy();
});

it("verifies the 4-digit code and routes like any sign-in", async () => {
  register.mockResolvedValue({ verificationRequired: true, otp: OTP });
  verifyEmail.mockResolvedValue({ accessToken: "t" });
  const user = renderForm();
  fillValid();
  await createAccount(user);
  await screen.findByRole("heading", { name: "Verify Your Email" });
  await user.click(screen.getAllByRole("textbox", { name: /of 4/ })[0]!);
  await user.paste("4821");
  await waitFor(() => expect(verifyEmail).toHaveBeenCalledWith({ email: "founder@example.com", code: "4821" }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/onboarding"));
});

it("shows API errors under their fields and keeps an email-taken error while other fields change", async () => {
  register.mockRejectedValue(new ApiError(409, { code: "EMAIL_TAKEN", message: "Taken" } as never));
  const user = renderForm();
  fillValid();
  await createAccount(user);
  await screen.findByText(/Unable to register/);
  type(/^Full Name/, "Asha R");
  expect(screen.getByText(/Unable to register/)).toBeTruthy();
  type(/^Email Address/, "other@example.com");
  await waitFor(() => expect(screen.queryByText(/Unable to register/)).toBeNull());
});

it("puts a server password rejection under the password field", async () => {
  register.mockRejectedValue(new ApiError(400, { code: "WEAK_PASSWORD", message: "This password is too common. Choose a less predictable one." } as never));
  const user = renderForm();
  fillValid();
  await createAccount(user);
  await screen.findByText("This password is too common. Choose a less predictable one.");
  expect(field(/^Password/).getAttribute("aria-invalid")).toBe("true");
});

it("checks blurred fields and rechecks confirmation when the password changes", () => {
  renderForm();
  fireEvent.blur(field(/^Full Name/));
  expect(screen.getByText("Full name is required.")).toBeTruthy();
  expect(field(/^Email Address/).hasAttribute("aria-invalid")).toBe(false);
  fillValid();
  fireEvent.blur(field(/^Confirm Password/));
  type(/^Password/, PASSWORD + "2");
  expect(screen.getByText("Passwords do not match.")).toBeTruthy();
  type(/^Password/, PASSWORD);
  expect(field(/^Confirm Password/).hasAttribute("aria-invalid")).toBe(false);
});
