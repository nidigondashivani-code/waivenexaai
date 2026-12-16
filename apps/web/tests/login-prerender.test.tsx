import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuth: () => ({ status: "loading", user: null, memberships: [], signIn: vi.fn(), establish: vi.fn(), routeAfterAuth: () => "/dashboard" }),
}));
import LoginPage from "@/app/(auth)/login/page";

it("has the sign-in form in the server HTML, with the password masked", () => {
  const html = renderToString(<LoginPage />);
  const page = new DOMParser().parseFromString(html, "text/html");
  expect(page.querySelector('input[type="email"]')).toBeTruthy();
  expect(page.querySelector('input[type="password"]')).toBeTruthy();
  expect(page.querySelector('button[type="submit"]')).toBeTruthy();
});
