import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, it, vi } from "vitest";

vi.mock("@/shared/controllers/router/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("@/controllers/providers/auth-provider", () => ({
  useAuth: () => ({ status: "loading", user: null, memberships: [], signIn: vi.fn(), establish: vi.fn(), routeAfterAuth: () => "/dashboard" }),
}));
import { LoginPanel } from "@/modules/authentication/components/LoginForm";
const LoginPage = () => <LoginPanel autoFocus={false} />;

/*
 * There is no server rendering any more; this checks the same property on the first render: the form
 * does not wait for effects, Suspense or the session check, so it shows as soon as the page's code runs.
 */
it("has the sign-in form in the first render, with the password masked", () => {
  const html = renderToString(
    <MemoryRouter initialEntries={["/login"]}>
      <LoginPage />
    </MemoryRouter>,
  );
  const page = new DOMParser().parseFromString(html, "text/html");
  expect(page.querySelector('input[type="email"]')).toBeTruthy();
  expect(page.querySelector('input[type="password"]')).toBeTruthy();
  expect(page.querySelector('button[type="submit"]')).toBeTruthy();
});
