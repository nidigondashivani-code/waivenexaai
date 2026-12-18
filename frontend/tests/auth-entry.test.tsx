import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";

vi.mock("@/shared/controllers/router/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/controllers/providers/auth-provider", () => ({
  useAuth: () => ({ status: "unauthenticated", user: null, memberships: [], signIn: vi.fn(), establish: vi.fn(), routeAfterAuth: () => "/dashboard" }),
}));
vi.mock("@/services/api/auth", () => ({ authApi: { oauthProviders: async () => ({ providers: [] }) } }));
import { AuthFlipCard } from "@/modules/authentication/components/AuthFlipCard";
import { maskEmail } from "@/modules/authentication/components/OtpVerificationCard";
import {
  validateSignupConfirmation,
  validateSignupEmail,
  validateSignupName,
  validateSignupPassword,
  validateSignupTerms,
} from "@/modules/authentication/utils/password-rules";

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(cleanup);

describe("Create Account validation (same rules and wording as the API)", () => {
  it("full name is required, whitespace does not count", () => {
    expect(validateSignupName("")).toBe("Full name is required.");
    expect(validateSignupName("   ")).toBe("Full name is required.");
    expect(validateSignupName("A")).toBeUndefined();
  });

  it("email is required and must be valid", () => {
    expect(validateSignupEmail("")).toBe("Email address is required.");
    expect(validateSignupEmail("not-an-email")).toBe("Enter a valid email address.");
    expect(validateSignupEmail(" a@b.co ")).toBeUndefined();
  });

  it.each([
    ["", "Password is required."],
    ["Ab1!", "Password must contain at least 8 characters."],
    ["abcdefg1!", "Password must contain at least one uppercase letter."],
    ["ABCDEFG1!", "Password must contain at least one lowercase letter."],
    ["Abcdefgh!", "Password must contain at least one number."],
    ["Abcdefgh1", "Password must contain at least one special character."],
    ["Abcdef1!", undefined],
  ])("password %j → %s", (password, message) => {
    expect(validateSignupPassword(password)).toBe(message);
  });

  it("confirmation is required and must match; terms must be accepted", () => {
    expect(validateSignupConfirmation("Abcdef1!", "")).toBe("Confirm password is required.");
    expect(validateSignupConfirmation("Abcdef1!", "Abcdef1?")).toBe("Passwords do not match.");
    expect(validateSignupConfirmation("Abcdef1!", "Abcdef1!")).toBeUndefined();
    expect(validateSignupTerms(false)).toBe("You must accept the Terms and Conditions.");
  });
});

it("masks the email shown on the verification step", () => {
  expect(maskEmail("alex.morgan@company.com")).toBe("a********n@company.com");
  expect(maskEmail("al@x.io")).toBe("a*@x.io");
});

describe("flip card", () => {
  it.each([
    ["login", "Sign in", "Create account"],
    ["register", "Create account", "Sign in"],
  ] as const)("on /%s shows one face and makes the other inert", (side, shown, hidden) => {
    const { container } = render(<AuthFlipCard side={side} />, { wrapper: MemoryRouter });
    const active = screen.getByRole("region", { name: shown });
    const inactive = container.querySelector(`section[aria-label="${hidden}"]`)!;
    expect(active.hasAttribute("inert")).toBe(false);
    expect(inactive.hasAttribute("inert")).toBe(true);
    expect(inactive.getAttribute("aria-hidden")).toBe("true");
  });
});
