/**
 * Mock global search (`GET /organizations/:orgId/search?q=&types=&limit=`) for the command palette,
 * mirroring services/authentication-service/src/foundation/search: each type is searched only when
 * the caller holds that module's read permission, and returns at most `limit` results.
 *
 * People, departments, teams and roles come from the core tables; workspaces, API keys, webhooks,
 * integrations and files are read from their modules' tables when those exist.
 */
import type { SearchResult } from "@/components/dashboard/header/command-palette";
import { badRequest, qs } from "../http";
import type { MockModule, OrgContext, Router } from "../router";
import type { MockDb } from "../core/tables";

type SearchType = SearchResult["type"];
const SEARCH_TYPES: SearchType[] = ["user", "team", "department", "apikey", "workspace", "webhook", "integration", "file", "role"];

const SEARCH_PERMISSIONS: Record<SearchType, string> = {
  user: "member:read",
  team: "team:read",
  department: "department:read",
  apikey: "apikey:read",
  workspace: "workspace:read",
  webhook: "webhook:read",
  integration: "integration:read",
  file: "storage:read",
  role: "role:read",
};

const ROUTES: Record<SearchType, string> = {
  user: "/dashboard/users",
  team: "/dashboard/teams",
  department: "/dashboard/departments",
  apikey: "/dashboard/api-keys",
  workspace: "/dashboard/workspaces",
  webhook: "/dashboard/webhooks",
  integration: "/dashboard/integrations",
  file: "/dashboard/storage",
  role: "/dashboard/roles",
};

type Row = Record<string, unknown>;
const href = (type: SearchType, id: string) => `${ROUTES[type]}?id=${encodeURIComponent(id)}`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const titleCase = (s: string) => s.toLowerCase().replace(/(^|[_\s-])(\w)/g, (_m, sep: string, c: string) => (sep ? " " : "") + c.toUpperCase());
const str = (v: unknown) => (typeof v === "string" ? v : null);
const has = (q: string, ...fields: unknown[]) => fields.some((f) => typeof f === "string" && f.toLowerCase().includes(q));
const byText = (f: (r: Row) => string) => (a: Row, b: Row) => f(a).localeCompare(f(b));

function rowsOf(db: MockDb, organizationId: string, name: string): Row[] {
  const v = db[name];
  return Array.isArray(v) ? (v as Row[]).filter((r) => r && typeof r === "object" && r.organizationId === organizationId) : [];
}

function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i ? 1 : 0)} ${units[i]}`;
}

function byType(ctx: OrgContext, type: SearchType, q: string, take: number): SearchResult[] {
  const { db, organizationId: org } = ctx;
  switch (type) {
    case "user":
      return db.memberships
        .filter((m) => m.organizationId === org && m.status !== "DEACTIVATED")
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .flatMap((m) => {
          const a = db.accounts.find((x) => x.id === m.userId);
          return a && has(q, a.name, a.email) ? [{ type, id: a.id, title: a.name, subtitle: m.status === "INVITED" ? `${a.email} · Invited` : a.email, href: href(type, a.id) }] : [];
        })
        .slice(0, take);
    case "team":
      return db.teams
        .filter((t) => t.organizationId === org && has(q, t.name, t.description))
        .sort((a, b) => a.name.localeCompare(b.name))
        .slice(0, take)
        .map((t) => ({ type, id: t.id, title: t.name, subtitle: plural(db.teamMembers.filter((x) => x.teamId === t.id).length, "member"), href: href(type, t.id) }));
    case "department":
      return db.departments
        .filter((d) => d.organizationId === org && has(q, d.name, d.description))
        .sort((a, b) => a.name.localeCompare(b.name))
        .slice(0, take)
        .map((d) => ({
          type,
          id: d.id,
          title: d.name,
          subtitle: plural(db.memberships.filter((m) => m.organizationId === org && m.departmentId === d.id && m.status === "ACTIVE").length, "member"),
          href: href(type, d.id),
        }));
    case "role":
      return db.customRoles
        .filter((r) => r.organizationId === org && has(q, r.name, r.key, r.description))
        .sort((a, b) => a.name.localeCompare(b.name))
        .slice(0, take)
        .map((r) => ({ type, id: r.id, title: r.name, subtitle: `Custom role · ${plural(r.permissions.length, "permission")}`, href: href(type, r.id) }));
    case "apikey": {
      // Organization keys, plus the caller's own personal tokens (never other people's).
      const keys = rowsOf(db, org, "apiKeys").filter(
        (k) => (k.kind === undefined || k.kind === "ORGANIZATION" || (k.kind === "PERSONAL" && k.userId === ctx.user.id)) && (has(q, k.name) || (str(k.prefix) ?? "").startsWith(q)),
      );
      return keys
        .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")))
        .slice(0, take)
        .map((k) => ({
          type,
          id: String(k.id),
          title: String(k.name),
          subtitle: `${str(k.prefix) ?? "wn_"}…${k.kind === "PERSONAL" ? " · Personal" : ""}${k.revokedAt ? " · Revoked" : ""}`,
          href: href(type, String(k.id)),
        }));
    }
    case "workspace":
      return rowsOf(db, org, "workspaces")
        .filter((w) => has(q, w.name, w.slug, w.description))
        .sort(byText((w) => String(w.name ?? "")))
        .slice(0, take)
        .map((w) => ({ type, id: String(w.id), title: String(w.name), subtitle: `/${String(w.slug ?? "")}${w.status === "ARCHIVED" ? " · Archived" : ""}`, href: href(type, String(w.id)) }));
    case "webhook":
      return rowsOf(db, org, "webhooks")
        .filter((w) => has(q, w.url, w.description))
        .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")))
        .slice(0, take)
        .map((w) => {
          const status = titleCase(String(w.status ?? "active"));
          const description = str(w.description);
          return { type, id: String(w.id), title: description || String(w.url), subtitle: description ? `${String(w.url)} · ${status}` : status, href: href(type, String(w.id)) };
        });
    case "integration":
      return rowsOf(db, org, "integrations")
        .filter((i) => has(q, i.provider, i.accountLabel, i.name))
        .sort(byText((i) => String(i.provider ?? "")))
        .slice(0, take)
        .map((i) => {
          const provider = String(i.provider ?? i.id);
          return {
            type,
            id: String(i.id ?? provider),
            title: str(i.name) ?? titleCase(provider),
            subtitle: [str(i.accountLabel), i.status ? titleCase(String(i.status)) : null].filter(Boolean).join(" · "),
            href: href(type, provider),
          };
        });
    case "file":
      return rowsOf(db, org, "files")
        .filter((f) => !f.deletedAt && has(q, f.name))
        .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")))
        .slice(0, take)
        .map((f) => ({ type, id: String(f.id), title: String(f.name), subtitle: `${String(f.mimeType ?? "file")} · ${formatBytes(Number(f.size ?? 0))}`, href: href(type, String(f.id)) }));
  }
}

function routes(r: Router) {
  r.org.get(
    "/search",
    (ctx) => {
      const q = (qs.str(ctx.query, "q") ?? "").trim();
      if (q.length < 2) throw badRequest("Type at least 2 characters", "VALIDATION_ERROR");
      if (q.length > 100) throw badRequest("q must be 100 characters or fewer", "VALIDATION_ERROR");
      const types = qs.list(ctx.query, "types").map((t) => t.trim());
      const unknown = types.filter((t) => !SEARCH_TYPES.includes(t as SearchType));
      if (unknown.length) throw badRequest(`Unknown search types: ${unknown.join(", ")}`, "VALIDATION_ERROR");
      const limitRaw = qs.str(ctx.query, "limit");
      const limit = limitRaw === undefined ? 5 : Number(limitRaw);
      if (!Number.isInteger(limit) || limit < 1 || limit > 20) throw badRequest("limit must be between 1 and 20", "VALIDATION_ERROR");
      const wanted = types.length ? [...new Set(types as SearchType[])] : SEARCH_TYPES;
      const allowed = wanted.filter((t) => ctx.can(SEARCH_PERMISSIONS[t]));
      const needle = q.toLowerCase();
      return { results: allowed.flatMap((t) => byType(ctx, t, needle, limit)) };
    },
    { permission: "org:read" },
  );
}

const mockModule: MockModule = {
  name: "search",
  routes,
};

export { mockModule as module };
