/**
 * Smoke test for every dashboard screen on the mock backend (the dummy data the app runs on with no
 * server). For each demo account it renders each dashboard page (and each tab of tabbed pages) through
 * the real route tree (guard, providers, dashboard shell, lazy page modules) in a memory router, waits until every request has settled, then checks that:
 *
 *   - the page rendered (no crash, no "Something went wrong");
 *   - every request it made was answered by the mock. A 403 is allowed only for roles without the
 *     permission (the page then shows "You don't have access"); the super admin must get no errors.
 *
 * A new page or tab only needs a line in PAGES below.
 */
import * as React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

/* ── Browser APIs jsdom lacks ─────────────────────────────────────────────── */

beforeAll(() => {
  const g = globalThis as Record<string, unknown>;
  g.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  g.IntersectionObserver ??= class {
    constructor(private cb: (e: { isIntersecting: boolean }[]) => void) {}
    observe() { this.cb([{ isIntersecting: true }]); }
    unobserve() {}
    disconnect() {}
    takeRecords() { return []; }
  };
  window.scrollTo = vi.fn();
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null,
    addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  URL.createObjectURL ??= () => "blob:mock";
  URL.revokeObjectURL ??= () => {};
  HTMLMediaElement.prototype.play = () => Promise.resolve();
  HTMLMediaElement.prototype.pause = () => {};
  HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
});

/* ── Record every request the mock backend answers ───────────────────────── */

interface Failure { method: string; path: string; status: number; message: string }
const failures: Failure[] = [];
let requests = 0;
let inFlight = 0;
let lastActivity = 0;

vi.mock("@/services/mock", async (load) => {
  const real = await load<typeof import("@/services/mock")>();
  return {
    ...real,
    mockRequest: async (method: string, path: string, body?: unknown) => {
      inFlight++;
      requests++;
      lastActivity = Date.now();
      try {
        return await real.mockRequest(method as never, path, body);
      } catch (err) {
        const e = err as { status?: number; message?: string };
        failures.push({ method, path, status: e.status ?? 0, message: e.message ?? String(err) });
        throw err;
      } finally {
        inFlight--;
        lastActivity = Date.now();
      }
    },
  };
});

/** Wait until no request has been running for a moment (queries, then the queries they enable). */
async function settle(timeoutMs = 30_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    await act(() => new Promise((r) => setTimeout(r, 40)));
    const main = document.querySelector("main#main");
    if (main?.textContent?.includes("Dashboard access required")) return;
    if (main && (requests > 0 || main.textContent?.includes("You don't have access")) &&
        inFlight === 0 && Date.now() - Math.max(lastActivity, start) > 150) return;
  }
}

/* ── The pages ───────────────────────────────────────────────────────────── */

interface PageCase {
  path: string;
  tabs?: string[];
  /** Route params, resolved once the mock data is seeded (e.g. the id of a real agent). */
  params?: () => Promise<Record<string, string>>;
}

const ORG = "/organizations/org_waivenexa";
const firstId = async (path: string) => {
  const { mockRequest } = await import("@/services/mock");
  const page = await mockRequest<{ items: { id: string }[] }>("GET", `${ORG}${path}?page=1&pageSize=1`);
  if (!page.items[0]) throw new Error(`no seed record at ${path}`);
  return page.items[0].id;
};

const PAGES: PageCase[] = [
  { path: "/dashboard" },
  { path: "/dashboard/account" },
  { path: "/dashboard/activity" },
  { path: "/dashboard/api-keys" },
  { path: "/dashboard/audit" },
  { path: "/dashboard/billing", tabs: ["overview", "plans", "invoices", "payment-methods", "details"] },
  { path: "/dashboard/departments" },
  { path: "/dashboard/developer", tabs: ["overview", "reference", "snippets", "oauth", "tokens", "webhooks", "logs"] },
  { path: "/dashboard/integrations" },
  { path: "/dashboard/notifications", tabs: ["inbox", "preferences"] },
  { path: "/dashboard/organization", tabs: ["profile", "branding", "hours", "localization", "locations"] },
  { path: "/dashboard/permissions", tabs: ["matrix", "catalog", "users"] },
  { path: "/dashboard/roles" },
  { path: "/dashboard/security", tabs: ["overview", "authentication", "sessions", "login-history", "ip-rules", "domains", "sso"] },
  { path: "/dashboard/settings", tabs: ["organization", "workspace", "localization", "appearance", "notifications", "security", "ai"] },
  { path: "/dashboard/storage" },
  { path: "/dashboard/teams" },
  { path: "/dashboard/users" },
  { path: "/dashboard/webhooks" },
  { path: "/dashboard/workspaces" },
  // Voice Platform
  { path: "/dashboard/voice" },
  { path: "/dashboard/voice/agents" },
  { path: "/dashboard/voice/agents/new" },
  { path: "/dashboard/voice/agents/[agentId]", params: async () => ({ agentId: await firstId("/voice/agents") }) },
  { path: "/dashboard/voice/analytics" },
  { path: "/dashboard/voice/calls", tabs: ["live", "history", "routing", "hours", "settings"] },
  { path: "/dashboard/voice/changer" },
  { path: "/dashboard/voice/cloning" },
  { path: "/dashboard/voice/conversations" },
  { path: "/dashboard/voice/conversations/[conversationId]", params: async () => ({ conversationId: await firstId("/voice/conversations") }) },
  { path: "/dashboard/voice/knowledge" },
  { path: "/dashboard/voice/library" },
  { path: "/dashboard/voice/profiles" },
  { path: "/dashboard/voice/providers" },
  { path: "/dashboard/voice/recordings" },
  { path: "/dashboard/voice/sector" },
  { path: "/dashboard/voice/settings" },
  { path: "/dashboard/voice/workflow" },
  // Knowledge Platform
  { path: "/dashboard/knowledge" },
  ...["bases", "collections", "documents", "crawler", "faq", "embeddings", "chunking", "search", "retrieval", "versioning", "analytics", "settings"].map(
    (section): PageCase => ({ path: `/dashboard/knowledge/${section}`, params: async () => ({ section }) }),
  ),
];

/* ── Rendering ───────────────────────────────────────────────────────────── */

class Boundary extends React.Component<{ children: React.ReactNode; onError: (e: Error) => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    this.props.onError(error);
  }
  render() {
    return this.state.failed ? <p>crashed</p> : this.props.children;
  }
}

const ACCOUNTS = ["superadmin", "owner", "manager", "employee"] as const;
type Account = (typeof ACCOUNTS)[number];

async function signInAs(who: Account) {
  const { resetMockDb } = await import("@/services/mock");
  const { signIn, currentProfile } = await import("@/services/mock/auth");
  localStorage.clear();
  resetMockDb();
  if (who === "owner") {
    const { getDb } = await import("@/services/mock/db");
    getDb().accounts.find((a) => a.email === "superadmin@waivenexa.ai")!.appRole = null;
  }
  const result = signIn(`${who === "owner" ? "superadmin" : who}@waivenexa.ai`, import.meta.env.VITE_MOCK_PASSWORD!, true);
  if (!result.ok) throw new Error(`demo sign-in failed: ${result.code}`);
  return currentProfile()!.memberships[0]!.permissions;
}

async function renderPage(page: PageCase, tab: string | undefined) {
  const [{ appRoutes }, { createMemoryRouter, RouterProvider }] = await Promise.all([import("@/routes"), import("react-router")]);
  const params = (await page.params?.()) ?? {};
  const pathname = page.path.replace(/\[(\w+)\]/g, (_, k: string) => params[k] ?? k);
  // The route guard reads the session hint cookie, as it would after a real sign-in.
  document.cookie = "wn_authed=1; Path=/";
  const router = createMemoryRouter(appRoutes, { initialEntries: [`${pathname}${tab ? `?tab=${tab}` : ""}`] });
  const errors: Error[] = [];
  const view = render(
    <Boundary onError={(e) => errors.push(e)}>
      <RouterProvider router={router} />
    </Boundary>,
  );
  await settle();
  // The guard must not have sent a signed-in member elsewhere.
  expect(router.state.location.pathname).toBe(pathname);
  return { view, errors };
}

const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
afterAll(() => {
  quiet.mockRestore();
  warn.mockRestore();
});
afterEach(() => cleanup());

// Load the app shell and the mock backend once, up front: the first import of the whole app is slow
// and would otherwise count against the first page's time limit.
beforeAll(async () => {
  await Promise.all([import("@/routes"), import("@/layouts/dashboard/dashboard-shell"), import("@/services/mock"), import("@/services/mock/auth")]);
}, 300_000);

it.each(["ADMIN"] as const)("blocks the retired %s dashboard", async (role) => {
  const { getDb } = await import("@/services/mock/db");
  await signInAs("manager");
  const membership = getDb().memberships.find((row) => row.userId === "usr_rohan")!;
  membership.role = role;
  const { view } = await renderPage({ path: "/dashboard/users" }, undefined);
  expect(view.container.textContent).toContain("Dashboard access required");
  expect(view.container.textContent).not.toContain("Create user");
});

for (const account of ACCOUNTS) {
  describe(`dashboards as ${account}`, () => {
    for (const page of PAGES) {
      for (const tab of page.tabs ?? [undefined]) {
        it(`${page.path}${tab ? `?tab=${tab}` : ""}`, { timeout: 60_000 }, async () => {
          const permissions = await signInAs(account);
          failures.length = 0;
          requests = 0;
          const { view, errors } = await renderPage(page, tab);

          expect(errors.map((e) => e.message), "page crashed").toEqual([]);
          const text = view.container.textContent ?? "";
          expect(text, "page shows an error").not.toMatch(/Something went wrong|crashed/);
          // The shell rendered past its loading skeleton (the session was restored).
          expect(view.container.querySelector("main#main"), "dashboard shell did not render").not.toBeNull();

          if (page.path === "/dashboard/users") {
            for (const label of ["Create user", "Invite people"]) {
              expect(view.container.textContent?.includes(label)).toBe(account === "superadmin" || account === "owner");
            }
          }

          // The page really loaded its data from the mock backend.
          const { dashboardPermission } = await import("@/config/navigation");
          const required = dashboardPermission(page.path);
          if (required && !permissions.includes(required)) {
            expect(view.container.querySelector("main#main")?.textContent).toContain("You don't have access");
          } else {
            expect(requests, "page made no requests").toBeGreaterThan(0);
          }
          const unexpected = failures.filter((f) => account === "superadmin" || f.status !== 403);
          expect(unexpected, `requests the mock could not answer on ${page.path}`).toEqual([]);
        });
      }
    }
  });
}
