/**
 * Smoke test for every dashboard screen on the mock backend (the dummy data the app runs on with no
 * server). For each demo account it renders each dashboard page (and each tab of tabbed pages) inside
 * the real dashboard shell and providers, waits until every request has settled, then checks that:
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

/* ── Router: a fake App Router whose location the test sets per page ─────── */

const location = { pathname: "/dashboard", search: "" };
const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() };

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => location.pathname,
  useSearchParams: () => new URLSearchParams(location.search),
  useParams: () => ({}),
  notFound: () => {
    throw new Error("notFound() called");
  },
  redirect: (to: string) => {
    throw new Error(`redirect(${to}) called`);
  },
}));

vi.mock("next/link", () => ({
  default: React.forwardRef<HTMLAnchorElement, Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { href: string | { pathname?: string }; prefetch?: boolean; replace?: boolean; scroll?: boolean }>(
    function Link({ href, prefetch: _p, replace: _r, scroll: _s, ...rest }, ref) {
      return <a ref={ref} href={typeof href === "string" ? href : href.pathname} {...rest} />;
    },
  ),
}));

/* ── Record every request the mock backend answers ───────────────────────── */

interface Failure { method: string; path: string; status: number; message: string }
const failures: Failure[] = [];
let requests = 0;
let inFlight = 0;
let lastActivity = 0;

vi.mock("@/lib/mock", async (load) => {
  const real = await load<typeof import("@/lib/mock")>();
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
async function settle(timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    await act(() => new Promise((r) => setTimeout(r, 40)));
    if (inFlight === 0 && Date.now() - lastActivity > 150) return;
  }
}

/* ── The pages ───────────────────────────────────────────────────────────── */

type PageModule = { default: (props: { params: Promise<Record<string, string>> }) => React.ReactNode | Promise<React.ReactNode> };
interface PageCase {
  path: string;
  load: () => Promise<PageModule>;
  tabs?: string[];
  /** Route params, resolved once the mock data is seeded (e.g. the id of a real agent). */
  params?: () => Promise<Record<string, string>>;
}

const ORG = "/organizations/org_waivenexa";
const firstId = async (path: string) => {
  const { mockRequest } = await import("@/lib/mock");
  const page = await mockRequest<{ items: { id: string }[] }>("GET", `${ORG}${path}?page=1&pageSize=1`);
  if (!page.items[0]) throw new Error(`no seed record at ${path}`);
  return page.items[0].id;
};

const P = "@/app/(dashboard)/dashboard";
const PAGES: PageCase[] = [
  { path: "/dashboard", load: () => import(`${P}/page`) },
  { path: "/dashboard/account", load: () => import(`${P}/account/page`) },
  { path: "/dashboard/activity", load: () => import(`${P}/activity/page`) },
  { path: "/dashboard/api-keys", load: () => import(`${P}/api-keys/page`) },
  { path: "/dashboard/audit", load: () => import(`${P}/audit/page`) },
  { path: "/dashboard/billing", load: () => import(`${P}/billing/page`), tabs: ["overview", "plans", "invoices", "payment-methods", "details"] },
  { path: "/dashboard/departments", load: () => import(`${P}/departments/page`) },
  { path: "/dashboard/developer", load: () => import(`${P}/developer/page`), tabs: ["overview", "reference", "snippets", "oauth", "tokens", "webhooks", "logs"] },
  { path: "/dashboard/integrations", load: () => import(`${P}/integrations/page`) },
  { path: "/dashboard/notifications", load: () => import(`${P}/notifications/page`), tabs: ["inbox", "preferences"] },
  { path: "/dashboard/organization", load: () => import(`${P}/organization/page`), tabs: ["profile", "branding", "hours", "localization", "locations"] },
  { path: "/dashboard/permissions", load: () => import(`${P}/permissions/page`), tabs: ["matrix", "catalog", "users"] },
  { path: "/dashboard/roles", load: () => import(`${P}/roles/page`) },
  { path: "/dashboard/security", load: () => import(`${P}/security/page`), tabs: ["overview", "authentication", "sessions", "login-history", "ip-rules", "domains", "sso"] },
  { path: "/dashboard/settings", load: () => import(`${P}/settings/page`), tabs: ["organization", "workspace", "localization", "appearance", "notifications", "security", "ai"] },
  { path: "/dashboard/storage", load: () => import(`${P}/storage/page`) },
  { path: "/dashboard/teams", load: () => import(`${P}/teams/page`) },
  { path: "/dashboard/users", load: () => import(`${P}/users/page`) },
  { path: "/dashboard/webhooks", load: () => import(`${P}/webhooks/page`) },
  { path: "/dashboard/workspaces", load: () => import(`${P}/workspaces/page`) },
  // Voice Platform
  { path: "/dashboard/voice", load: () => import(`${P}/voice/page`) },
  { path: "/dashboard/voice/agents", load: () => import(`${P}/voice/agents/page`) },
  { path: "/dashboard/voice/agents/new", load: () => import(`${P}/voice/agents/new/page`) },
  { path: "/dashboard/voice/agents/[agentId]", load: () => import(`${P}/voice/agents/[agentId]/page`), params: async () => ({ agentId: await firstId("/voice/agents") }) },
  { path: "/dashboard/voice/analytics", load: () => import(`${P}/voice/analytics/page`) },
  { path: "/dashboard/voice/calls", load: () => import(`${P}/voice/calls/page`), tabs: ["live", "history", "routing", "hours", "settings"] },
  { path: "/dashboard/voice/changer", load: () => import(`${P}/voice/changer/page`) },
  { path: "/dashboard/voice/cloning", load: () => import(`${P}/voice/cloning/page`) },
  { path: "/dashboard/voice/conversations", load: () => import(`${P}/voice/conversations/page`) },
  { path: "/dashboard/voice/conversations/[conversationId]", load: () => import(`${P}/voice/conversations/[conversationId]/page`), params: async () => ({ conversationId: await firstId("/voice/conversations") }) },
  { path: "/dashboard/voice/knowledge", load: () => import(`${P}/voice/knowledge/page`) },
  { path: "/dashboard/voice/library", load: () => import(`${P}/voice/library/page`) },
  { path: "/dashboard/voice/profiles", load: () => import(`${P}/voice/profiles/page`) },
  { path: "/dashboard/voice/providers", load: () => import(`${P}/voice/providers/page`) },
  { path: "/dashboard/voice/recordings", load: () => import(`${P}/voice/recordings/page`) },
  { path: "/dashboard/voice/settings", load: () => import(`${P}/voice/settings/page`) },
  { path: "/dashboard/voice/workflow", load: () => import(`${P}/voice/workflow/page`) },
  // Knowledge Platform
  { path: "/dashboard/knowledge", load: () => import(`${P}/knowledge/page`) },
  ...["bases", "collections", "documents", "crawler", "faq", "embeddings", "chunking", "search", "retrieval", "versioning", "analytics", "settings"].map(
    (section): PageCase => ({ path: `/dashboard/knowledge/${section}`, load: () => import(`${P}/knowledge/[section]/page`), params: async () => ({ section }) }),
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

const ACCOUNTS = ["superadmin", "admin", "manager", "employee"] as const;
type Account = (typeof ACCOUNTS)[number];

async function signInAs(who: Account) {
  const { resetMockDb } = await import("@/lib/mock");
  const { signIn } = await import("@/lib/mock/auth");
  localStorage.clear();
  resetMockDb();
  const result = signIn(`${who}@waivenexa.ai`, "Admin@123", true);
  if (!result.ok) throw new Error(`demo sign-in failed: ${result.code}`);
}

async function renderPage(page: PageCase, tab: string | undefined) {
  const [{ Providers }, { DashboardShell }, mod] = await Promise.all([
    import("@/components/providers"),
    import("@/components/dashboard/dashboard-shell"),
    page.load(),
  ]);
  const params = (await page.params?.()) ?? {};
  location.pathname = page.path.replace(/\[(\w+)\]/g, (_, k: string) => params[k] ?? k);
  location.search = tab ? `?tab=${tab}` : "";
  let element = await mod.default({ params: Promise.resolve(params) });
  // Nested layouts, as the App Router would wrap the page.
  if (page.path.startsWith("/dashboard/voice")) {
    const { default: VoiceLayout } = await import(`${P}/voice/layout`);
    element = <VoiceLayout>{element}</VoiceLayout>;
  }
  const errors: Error[] = [];
  const view = render(
    <Providers>
      <DashboardShell>
        <Boundary onError={(e) => errors.push(e)}>{element}</Boundary>
      </DashboardShell>
    </Providers>,
  );
  await settle();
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
  await Promise.all([import("@/components/providers"), import("@/components/dashboard/dashboard-shell"), import("@/lib/mock"), import("@/lib/mock/auth")]);
}, 300_000);

for (const account of ACCOUNTS) {
  describe(`dashboards as ${account}`, () => {
    for (const page of PAGES) {
      for (const tab of page.tabs ?? [undefined]) {
        it(`${page.path}${tab ? `?tab=${tab}` : ""}`, { timeout: 60_000 }, async () => {
          await signInAs(account);
          failures.length = 0;
          requests = 0;
          const { view, errors } = await renderPage(page, tab);

          expect(errors.map((e) => e.message), "page crashed").toEqual([]);
          const text = view.container.textContent ?? "";
          expect(text, "page shows an error").not.toMatch(/Something went wrong|crashed/);
          // The shell rendered past its loading skeleton (the session was restored).
          expect(view.container.querySelector("main#main"), "dashboard shell did not render").not.toBeNull();

          // The page really loaded its data from the mock backend.
          expect(requests, "page made no requests").toBeGreaterThan(0);
          const unexpected = failures.filter((f) => account === "superadmin" || f.status !== 403);
          expect(unexpected, `requests the mock could not answer on ${page.path}`).toEqual([]);
        });
      }
    }
  });
}
