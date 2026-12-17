/**
 * A tiny in-browser HTTP router for the mock API. Modules register routes with the same paths as
 * services/authentication-service; src/services/api/client.ts sends requests here when DATA_SOURCE=mock.
 *
 *   r.get("/auth/me", (ctx) => …)                                   account-level route
 *   r.org.get("/users", (ctx) => …, { permission: "member:read" })  /organizations/:orgId/users
 */
import type { LogActor } from "@/modules/foundation/activity/types";
import { forbidden, MockHttpError, notFound, unauthorized, type Query } from "./http";
import { readSession, type MockSession } from "./session";
import type { AccountRow, MembershipRow, MockDb, OrganizationRow } from "./core/tables";
import { effectivePermissions } from "./core/views";

export type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

export interface RequestContext {
  db: MockDb;
  method: Method;
  path: string;
  params: Record<string, string>;
  query: Query;
  /** JSON body, or the non-file fields of a multipart upload. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
  /** The uploaded file of a multipart request (the last one when several were sent). */
  file: File | null;
  /** Every uploaded file of a multipart request, in order. */
  files: File[];
  session: MockSession | null;
  /** The signed-in account. Throws 401 when signed out. */
  user: AccountRow;
  /** Who did it, for activity and audit logs. */
  actor: LogActor;
}

export interface OrgContext extends RequestContext {
  organizationId: string;
  org: OrganizationRow;
  membership: MembershipRow;
  permissions: ReadonlySet<string>;
  can: (...permissions: string[]) => boolean;
  /** Throws 403 unless the caller has every listed permission. */
  require: (...permissions: string[]) => void;
}

export type Handler<C> = (ctx: C) => unknown | Promise<unknown>;

interface RouteOptions {
  /** Account routes: allow signed-out callers (login, register, reference data). */
  public?: boolean;
  /** Org routes: required permission(s). */
  permission?: string | string[];
}

interface Route {
  method: Method;
  segments: string[];
  /** 0 = static, 1 = param, per segment; lower sorts first so `/users/lookup` beats `/users/:id`. */
  rank: number[];
  org: boolean;
  options: RouteOptions;
  handler: Handler<RequestContext> | Handler<OrgContext>;
}

const split = (p: string) => p.split("/").filter(Boolean);

export class Router {
  private routes: Route[] = [];

  private add(method: Method, pattern: string, handler: Route["handler"], options: RouteOptions = {}, org = false) {
    const segments = split(org ? `/organizations/:orgId/${pattern}` : pattern);
    this.routes.push({ method, segments, rank: segments.map((s) => (s.startsWith(":") ? 1 : 0)), org, options, handler });
  }

  get = (p: string, h: Handler<RequestContext>, o?: RouteOptions) => this.add("GET", p, h as Route["handler"], o);
  post = (p: string, h: Handler<RequestContext>, o?: RouteOptions) => this.add("POST", p, h as Route["handler"], o);
  patch = (p: string, h: Handler<RequestContext>, o?: RouteOptions) => this.add("PATCH", p, h as Route["handler"], o);
  put = (p: string, h: Handler<RequestContext>, o?: RouteOptions) => this.add("PUT", p, h as Route["handler"], o);
  delete = (p: string, h: Handler<RequestContext>, o?: RouteOptions) => this.add("DELETE", p, h as Route["handler"], o);

  /** Routes under `/organizations/:orgId`: the caller must be an active member. */
  readonly org = {
    get: (p: string, h: Handler<OrgContext>, o?: RouteOptions) => this.add("GET", p, h as Route["handler"], o, true),
    post: (p: string, h: Handler<OrgContext>, o?: RouteOptions) => this.add("POST", p, h as Route["handler"], o, true),
    patch: (p: string, h: Handler<OrgContext>, o?: RouteOptions) => this.add("PATCH", p, h as Route["handler"], o, true),
    put: (p: string, h: Handler<OrgContext>, o?: RouteOptions) => this.add("PUT", p, h as Route["handler"], o, true),
    delete: (p: string, h: Handler<OrgContext>, o?: RouteOptions) => this.add("DELETE", p, h as Route["handler"], o, true),
  };

  private match(method: Method, path: string) {
    const parts = split(path);
    let best: { route: Route; params: Record<string, string> } | null = null;
    for (const route of this.routes) {
      if (route.method !== method || route.segments.length !== parts.length) continue;
      const params: Record<string, string> = {};
      const ok = route.segments.every((seg, i) => {
        if (seg.startsWith(":")) return (params[seg.slice(1)] = decodeURIComponent(parts[i]!)), true;
        return seg === parts[i];
      });
      if (!ok) continue;
      if (!best || route.rank.join("") < best.route.rank.join("")) best = { route, params };
    }
    return best;
  }

  async handle(db: MockDb, method: Method, url: string, payload: unknown): Promise<unknown> {
    const [pathname = "", search = ""] = url.split("?");
    const found = this.match(method, pathname);
    if (!found) throw new MockHttpError(404, "NOT_FOUND", `Cannot ${method} ${pathname} (no mock handler).`);

    const query: Query = {};
    new URLSearchParams(search).forEach((v, k) => {
      const prev = query[k];
      query[k] = prev === undefined ? v : Array.isArray(prev) ? [...prev, v] : [prev, v];
    });

    let body: unknown = payload;
    let file: File | null = null;
    const files: File[] = [];
    if (typeof FormData !== "undefined" && payload instanceof FormData) {
      const fields: Record<string, string> = {};
      payload.forEach((v, k) => {
        if (typeof v === "string") fields[k] = v;
        else {
          file = v as File;
          files.push(v as File);
        }
      });
      body = fields;
    }

    const session = readSession();
    const account = session ? db.accounts.find((a) => a.id === session.userId) : undefined;
    const { route, params } = found;
    if (!route.options.public && !account) throw unauthorized();

    const base: RequestContext = {
      db,
      method,
      path: pathname,
      params,
      query,
      body: body ?? {},
      file,
      files,
      session: account ? session : null,
      get user() {
        if (!account) throw unauthorized();
        return account;
      },
      actor: account
        ? { type: "user", user: { id: account.id, name: account.name, email: account.email, avatarUrl: account.avatarUrl }, apiKeyId: null, label: account.email }
        : { type: "system", user: null, apiKeyId: null, label: "System" },
    };

    if (!route.org) return (route.handler as Handler<RequestContext>)(base);

    const organizationId = params.orgId!;
    const org = db.organizations.find((o) => o.id === organizationId);
    const membership = db.memberships.find((m) => m.organizationId === organizationId && m.userId === account!.id && m.status === "ACTIVE");
    if (!org || !membership) throw notFound("Organization");
    const permissions = new Set(effectivePermissions(db, membership));
    const can = (...ps: string[]) => ps.every((p) => permissions.has(p));
    const require = (...ps: string[]) => {
      if (!can(...ps)) throw forbidden(`You need the ${ps.filter((p) => !permissions.has(p)).join(", ")} permission to do that.`);
    };
    const needed = route.options.permission;
    if (needed) require(...(Array.isArray(needed) ? needed : [needed]));
    const ctx: OrgContext = Object.assign(Object.create(Object.getPrototypeOf(base)), base, {
      organizationId,
      org,
      membership,
      permissions,
      can,
      require,
    });
    // Keep the `user` getter (Object.assign copies its value, which is fine: the account exists here).
    return (route.handler as Handler<OrgContext>)(ctx);
  }
}

/** A mock module: optional seed data plus its routes. */
export interface MockModule {
  name: string;
  /** Add this module's tables / rows. Runs once, after the core tables are seeded. */
  seed?: (db: MockDb) => void;
  routes: (r: Router) => void;
}
