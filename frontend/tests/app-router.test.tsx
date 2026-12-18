import { act, cleanup, render, screen } from "@testing-library/react";
import { allNavItems, dashboardPermission, isNavItemActive } from "@/config/navigation";
import { createMemoryRouter, matchRoutes, RouterProvider } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { appRoutes } from "@/routes";

/** Every path the router settled on, in order. */
let seen: string[] = [];

/** The real route tree (guard, layouts, lazy pages, metadata) in a memory router. */
async function open(url: string) {
  const router = createMemoryRouter(appRoutes, { initialEntries: [url] });
  seen = [];
  router.subscribe((state) => seen.push(state.location.pathname));
  render(<RouterProvider router={router} />);
  await act(async () => {
    await vi.waitFor(() => expect(router.state.initialized && router.state.navigation.state === "idle").toBe(true), { timeout: 20_000 });
  });
  return router;
}

beforeAll(() => {
  const g = globalThis as Record<string, unknown>;
  g.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  g.IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } };
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  window.scrollTo = () => {};
});

afterEach(() => {
  cleanup();
  document.cookie = "wn_authed=; Path=/; Max-Age=0";
});

describe("app router", { timeout: 60_000 }, () => {
  it("matches each navigation target with its page and permission", () => {
    for (const item of allNavItems()) {
      const matches = matchRoutes(appRoutes, item.href);
      expect(matches, item.href).toBeTruthy();
      expect(matches?.at(-1)?.route.path, item.href).not.toBe("*");
      expect(isNavItemActive(item, item.href), item.href).toBe(true);
      expect(dashboardPermission(item.href), item.href).toBe(item.permission);
    }
    expect(dashboardPermission("/Dashboard/Voice/Agents/123/")).toBe("voice:read");
    expect(dashboardPermission("/dashboard/knowledge/analytics")).toBe("knowledge:analytics");
  });

  it("preserves the login destination across back and forward", async () => {
    const router = await open("/dashboard/users?tab=active");
    const login = router.state.location;
    expect(login.pathname).toBe("/login");
    expect(new URLSearchParams(login.search).get("next")).toBe("/dashboard/users?tab=active");
    await act(() => router.navigate("/register"));
    await act(() => router.navigate(-1));
    await vi.waitFor(() => expect(router.state.location.search).toBe(login.search));
    await act(() => router.navigate(1));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/register"));
  });

  it("shows the not-found page for an unknown URL, with its title", async () => {
    await open("/no-such-page");
    expect(await screen.findByText("This page doesn't exist")).toBeTruthy();
    await vi.waitFor(() => expect(document.title).toBe("Page not found · WaveNexa AI"));
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex, nofollow");
  });

  it("answers an unknown feature slug with the not-found page", async () => {
    await open("/features/not-a-product");
    expect(await screen.findByText("This page doesn't exist")).toBeTruthy();
  });

  it("sends signed-out visitors from the dashboard to sign in, keeping the destination", async () => {
    const router = await open("/dashboard/users?status=active");
    expect(router.state.location.pathname + router.state.location.search).toBe("/login?next=%2Fdashboard%2Fusers%3Fstatus%3Dactive");
    await vi.waitFor(() => expect(document.title).toBe("Sign in · WaveNexa AI"));
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe("http://localhost:3000/login");
  });

  // Only the hint cookie, no real session: the guard sends the visitor to the module, the app then finds
  // no session, clears the stale hint, and the guard sends them to sign in with that module as `next`.
  it("sends signed-in visitors from a feature page to its dashboard", async () => {
    document.cookie = "wn_authed=1; Path=/";
    const router = await open("/features/voice-ai");
    await vi.waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe("/login?next=%2Fdashboard%2Fvoice"));
  });

  it("redirects old URLs", async () => {
    expect((await open("/dashboard/crm/contacts")).state.location.pathname).toBe("/features/crm");
  });
});
