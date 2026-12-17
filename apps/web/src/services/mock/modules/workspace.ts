/**
 * Mock Workspaces (apps/api/src/modules/organization/workspaces): list / detail / create / rename,
 * archive / restore / delete, members with a workspace role, and per-workspace settings.
 *
 * Tables (read by other modules):
 *   workspaces        WorkspaceRow        — see below; `workspaceView()` turns it into the API's `Workspace`
 *   workspaceMembers  WorkspaceMemberRow  — { workspaceId, userId, role, addedById, addedAt }
 */
import type { PreferenceValue, Workspace, WorkspaceDetail, WorkspaceMember, WorkspaceRole, WorkspaceSettings, WorkspaceStatus } from "@/modules/organization/workspaces/models/types";
import seedData from "../data/workspace.json";
import { badRequest, conflict, daysAgo, forbidden, matchesSearch, MockHttpError, notFound, nowIso, qs, slugify, uid } from "../http";
import type { MockModule, OrgContext, Router } from "../router";
import { logActivity, logAudit } from "../core/logs";
import { DEMO_ORG_ID } from "../core/seed";
import { table, type MockDb } from "../core/tables";
import { userSummary } from "../core/views";

export interface WorkspaceRow {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  description: string | null;
  status: WorkspaceStatus;
  archivedAt: string | null;
  /** #RRGGBB, upper case */
  color: string;
  icon: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
  /** Overrides of organization defaults (null = inherit) and free-form preferences. */
  settings: {
    timezone: string | null;
    defaultLanguage: string | null;
    allowMemberInvites: boolean;
    preferences: Record<string, PreferenceValue>;
    updatedAt: string | null;
  };
}

export interface WorkspaceMemberRow {
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  addedById: string | null;
  addedAt: string;
}

export const DEFAULT_WORKSPACE_COLOR = "#2563EB";
const ROLES: WorkspaceRole[] = ["ADMIN", "MEMBER", "VIEWER"];
const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
const PREFERENCE_KEY = /^[a-zA-Z][\w.-]{0,63}$/;
const MODULE = "Workspaces";

export const workspacesTable = (db: MockDb) => table<WorkspaceRow>(db, "workspaces");
export const workspaceMembersTable = (db: MockDb) => table<WorkspaceMemberRow>(db, "workspaceMembers");

/** The API's `Workspace` for a row. */
export function workspaceView(db: MockDb, w: WorkspaceRow): Workspace {
  return {
    id: w.id,
    organizationId: w.organizationId,
    name: w.name,
    slug: w.slug,
    description: w.description,
    status: w.status,
    archivedAt: w.archivedAt,
    memberCount: workspaceMembersTable(db).filter((m) => m.workspaceId === w.id).length,
    color: w.color,
    icon: w.icon,
    createdById: w.createdById,
    createdAt: w.createdAt,
    updatedAt: w.updatedAt,
  };
}

function settingsView(w: WorkspaceRow): WorkspaceSettings {
  return { workspaceId: w.id, color: w.color, icon: w.icon, ...w.settings };
}

/** Workspaces of an organization (oldest first, like the API). */
export const orgWorkspaces = (db: MockDb, organizationId: string) =>
  workspacesTable(db)
    .filter((w) => w.organizationId === organizationId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

/** Workspaces a person belongs to in an organization. */
export const workspacesOfUser = (db: MockDb, organizationId: string, userId: string) => {
  const ids = new Set(workspaceMembersTable(db).filter((m) => m.userId === userId).map((m) => m.workspaceId));
  return orgWorkspaces(db, organizationId).filter((w) => ids.has(w.id));
};

function requireWorkspace(ctx: OrgContext): WorkspaceRow {
  const w = workspacesTable(ctx.db).find((x) => x.id === ctx.params.id && x.organizationId === ctx.organizationId);
  if (!w) throw notFound("Workspace", "WORKSPACE_NOT_FOUND");
  return w;
}

function memberView(db: MockDb, m: WorkspaceMemberRow): WorkspaceMember {
  return { user: userSummary(db, m.userId)!, role: m.role, addedById: m.addedById, addedAt: m.addedAt };
}

function assertActiveMembers(ctx: OrgContext, userIds: string[]) {
  const missing = [...new Set(userIds)].filter(
    (id) => !ctx.db.memberships.some((m) => m.organizationId === ctx.organizationId && m.userId === id && m.status === "ACTIVE"),
  );
  if (missing.length) throw badRequest("Some people are not active members of this organization", "MEMBER_NOT_FOUND", { userIds: missing });
}

function slugTaken(slug: string) {
  return new MockHttpError(409, "SLUG_TAKEN", "A workspace with this slug already exists in the organization", { slug, field: "slug" });
}

const text = (v: unknown, max: number, field: string): string | null => {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") throw badRequest(`${field} must be text`);
  const s = v.trim();
  if (s.length > max) throw badRequest(`${field} must be ${max} characters or fewer`);
  return s === "" ? null : s;
};

const requireName = (v: unknown) => {
  const name = typeof v === "string" ? v.trim() : "";
  if (name.length < 2 || name.length > 100) throw badRequest("name must be 2-100 characters", "VALIDATION_FAILED", { field: "name" });
  return name;
};

const requireSlug = (v: unknown) => {
  const s = typeof v === "string" ? v.trim() : "";
  if (!SLUG.test(s)) throw badRequest("slug must be 3-48 lowercase letters, digits or hyphens", "VALIDATION_FAILED", { field: "slug" });
  return s;
};

const requireRole = (v: unknown, fallback?: WorkspaceRole): WorkspaceRole => {
  if (v === undefined && fallback) return fallback;
  if (!ROLES.includes(v as WorkspaceRole)) throw badRequest("role must be ADMIN, MEMBER or VIEWER");
  return v as WorkspaceRole;
};

const audited = (db: MockDb, w: WorkspaceRow) => workspaceView(db, w) as unknown as Record<string, unknown>;

const short = () => Math.random().toString(36).slice(2, 6);

/** Creates a workspace (also used by the onboarding wizard). The creator becomes its admin. */
export function createWorkspace(ctx: OrgContext, body: Record<string, unknown>): Workspace {
  if (!["OWNER", "ADMIN"].includes(ctx.membership.role)) throw forbidden("Only organization admins and owners can create workspaces.", "INSUFFICIENT_ROLE");
  const name = requireName(body.name);
  const explicit = body.slug !== undefined && body.slug !== null && body.slug !== "";
  const rows = workspacesTable(ctx.db);
  const taken = (s: string) => rows.some((w) => w.organizationId === ctx.organizationId && w.slug === s);
  let slug = explicit ? requireSlug(body.slug) : slugify(name) || "workspace";
  if (slug.length < 3) slug = `${slug}-ws`;
  if (taken(slug)) {
    if (explicit) throw slugTaken(slug);
    slug = `${slugify(name).slice(0, 40)}-${short()}`;
  }
  if (body.color !== undefined && !HEX.test(String(body.color))) throw badRequest("color must be #RRGGBB");
  const memberIds = Array.isArray(body.memberIds) ? (body.memberIds as string[]) : [];
  assertActiveMembers(ctx, memberIds);
  const now = nowIso();
  const w: WorkspaceRow = {
    id: uid("ws"),
    organizationId: ctx.organizationId,
    name,
    slug,
    description: text(body.description, 500, "description"),
    status: "ACTIVE",
    archivedAt: null,
    color: body.color ? String(body.color).toUpperCase() : DEFAULT_WORKSPACE_COLOR,
    icon: text(body.icon, 32, "icon"),
    createdById: ctx.user.id,
    createdAt: now,
    updatedAt: now,
    settings: { timezone: null, defaultLanguage: null, allowMemberInvites: true, preferences: {}, updatedAt: null },
  };
  rows.push(w);
  const members = new Map<string, WorkspaceRole>(memberIds.map((id) => [id, "MEMBER"]));
  members.set(ctx.user.id, "ADMIN");
  for (const [userId, role] of members) workspaceMembersTable(ctx.db).push({ workspaceId: w.id, userId, role, addedById: ctx.user.id, addedAt: now });
  logActivity(ctx, { category: "ORGANIZATION", action: "workspace.created", description: `Created workspace ${w.name}`, target: { type: "workspace", id: w.id } });
  logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "Workspace", entityId: w.id, newValue: audited(ctx.db, w) });
  return workspaceView(ctx.db, w);
}

function setStatus(ctx: OrgContext, status: WorkspaceStatus): Workspace {
  const w = requireWorkspace(ctx);
  if (w.status === status) return workspaceView(ctx.db, w);
  const before = audited(ctx.db, w);
  w.status = status;
  w.archivedAt = status === "ARCHIVED" ? nowIso() : null;
  w.updatedAt = nowIso();
  const verb = status === "ARCHIVED" ? "archived" : "restored";
  logActivity(ctx, { category: "ORGANIZATION", action: `workspace.${verb}`, description: `${verb[0]!.toUpperCase()}${verb.slice(1)} workspace ${w.name}`, target: { type: "workspace", id: w.id } });
  logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Workspace", entityId: w.id, oldValue: before, newValue: audited(ctx.db, w) });
  return workspaceView(ctx.db, w);
}

function routes(r: Router) {
  r.org.get(
    "/workspaces",
    (ctx) => {
      const status = qs.str(ctx.query, "status");
      const search = qs.str(ctx.query, "search");
      const rows = orgWorkspaces(ctx.db, ctx.organizationId).filter((w) => (!status || w.status === status) && matchesSearch(search, w.name, w.slug, w.description));
      return { workspaces: rows.map((w) => workspaceView(ctx.db, w)) };
    },
    { permission: "workspace:read" },
  );

  r.org.post("/workspaces", (ctx) => createWorkspace(ctx, ctx.body), { permission: "workspace:create" });

  r.org.get("/workspaces/:id", (ctx): WorkspaceDetail => {
    const w = requireWorkspace(ctx);
    return { ...workspaceView(ctx.db, w), settings: settingsView(w) };
  }, { permission: "workspace:read" });

  r.org.patch(
    "/workspaces/:id",
    (ctx) => {
      const w = requireWorkspace(ctx);
      const before = audited(ctx.db, w);
      const b = ctx.body as Record<string, unknown>;
      if (b.name !== undefined) w.name = requireName(b.name);
      if (b.slug !== undefined) {
        const slug = requireSlug(b.slug);
        if (slug !== w.slug && workspacesTable(ctx.db).some((x) => x.organizationId === ctx.organizationId && x.slug === slug && x.id !== w.id)) throw slugTaken(slug);
        w.slug = slug;
      }
      if (b.description !== undefined) w.description = text(b.description, 500, "description");
      w.updatedAt = nowIso();
      logActivity(ctx, { category: "ORGANIZATION", action: "workspace.updated", description: `Updated workspace ${w.name}`, target: { type: "workspace", id: w.id } });
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Workspace", entityId: w.id, oldValue: before, newValue: audited(ctx.db, w) });
      return workspaceView(ctx.db, w);
    },
    { permission: "workspace:update" },
  );

  r.org.post("/workspaces/:id/archive", (ctx) => setStatus(ctx, "ARCHIVED"), { permission: "workspace:update" });
  r.org.post("/workspaces/:id/restore", (ctx) => setStatus(ctx, "ACTIVE"), { permission: "workspace:update" });

  r.org.delete(
    "/workspaces/:id",
    (ctx) => {
      const w = requireWorkspace(ctx);
      const before = audited(ctx.db, w);
      const rows = workspacesTable(ctx.db);
      rows.splice(rows.indexOf(w), 1);
      const members = workspaceMembersTable(ctx.db);
      for (let i = members.length - 1; i >= 0; i--) if (members[i]!.workspaceId === w.id) members.splice(i, 1);
      // Files are kept, unassigned (like the API).
      for (const f of table<{ workspaceId: string | null }>(ctx.db, "files")) if (f.workspaceId === w.id) f.workspaceId = null;
      logActivity(ctx, { category: "ORGANIZATION", action: "workspace.deleted", description: `Deleted workspace ${w.name}`, target: { type: "workspace", id: w.id } });
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "Workspace", entityId: w.id, oldValue: before });
      return { success: true };
    },
    { permission: "workspace:delete" },
  );

  /* ── members ─────────────────────────────────────────────────────────── */
  r.org.get(
    "/workspaces/:id/members",
    (ctx) => {
      const w = requireWorkspace(ctx);
      const members = workspaceMembersTable(ctx.db)
        .filter((m) => m.workspaceId === w.id && userSummary(ctx.db, m.userId))
        .sort((a, b) => a.addedAt.localeCompare(b.addedAt));
      return { members: members.map((m) => memberView(ctx.db, m)) };
    },
    { permission: "workspace:read" },
  );

  r.org.post(
    "/workspaces/:id/members",
    (ctx) => {
      const w = requireWorkspace(ctx);
      const userIds = ctx.body.userIds;
      if (!Array.isArray(userIds) || userIds.length === 0) throw badRequest("userIds must contain at least 1 person");
      const role = requireRole(ctx.body.role, "MEMBER");
      assertActiveMembers(ctx, userIds);
      const table_ = workspaceMembersTable(ctx.db);
      const existing = new Set(table_.filter((m) => m.workspaceId === w.id).map((m) => m.userId));
      const added = [...new Set(userIds as string[])].filter((u) => !existing.has(u));
      const now = nowIso();
      for (const userId of added) {
        table_.push({ workspaceId: w.id, userId, role, addedById: ctx.user.id, addedAt: now });
        const who = userSummary(ctx.db, userId);
        logActivity(ctx, {
          category: "ORGANIZATION",
          action: "workspace.member_added",
          description: `Added ${who?.name ?? userId} to ${w.name} as ${role.toLowerCase()}`,
          target: { type: "workspace", id: w.id },
          metadata: { userId, role },
        });
        logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "WorkspaceMember", entityId: `${w.id}:${userId}`, newValue: { workspaceId: w.id, userId, role } });
      }
      const members = table_.filter((m) => m.workspaceId === w.id).map((m) => memberView(ctx.db, m));
      return { members, added: added.length };
    },
    { permission: "workspace:update" },
  );

  const requireMember = (ctx: OrgContext, w: WorkspaceRow) => {
    const m = workspaceMembersTable(ctx.db).find((x) => x.workspaceId === w.id && x.userId === ctx.params.userId);
    if (!m) throw notFound("Workspace member", "WORKSPACE_MEMBER_NOT_FOUND");
    return m;
  };

  r.org.patch(
    "/workspaces/:id/members/:userId",
    (ctx) => {
      const w = requireWorkspace(ctx);
      const m = requireMember(ctx, w);
      const role = requireRole(ctx.body.role);
      const before = m.role;
      m.role = role;
      const who = userSummary(ctx.db, m.userId);
      logActivity(ctx, {
        category: "ORGANIZATION",
        action: "workspace.updated",
        description: `Changed ${who?.name ?? m.userId}'s role in ${w.name} to ${role.toLowerCase()}`,
        target: { type: "workspace", id: w.id },
      });
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "WorkspaceMember", entityId: `${w.id}:${m.userId}`, oldValue: { role: before }, newValue: { role } });
      return memberView(ctx.db, m);
    },
    { permission: "workspace:update" },
  );

  r.org.delete(
    "/workspaces/:id/members/:userId",
    (ctx) => {
      const w = requireWorkspace(ctx);
      const m = requireMember(ctx, w);
      const rows = workspaceMembersTable(ctx.db);
      rows.splice(rows.indexOf(m), 1);
      const who = userSummary(ctx.db, m.userId);
      logActivity(ctx, { category: "ORGANIZATION", action: "workspace.member_removed", description: `Removed ${who?.name ?? m.userId} from ${w.name}`, target: { type: "workspace", id: w.id } });
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "WorkspaceMember", entityId: `${w.id}:${m.userId}`, oldValue: { workspaceId: w.id, userId: m.userId, role: m.role } });
      return { success: true };
    },
    { permission: "workspace:update" },
  );

  /* ── settings ────────────────────────────────────────────────────────── */
  r.org.get("/workspaces/:id/settings", (ctx) => settingsView(requireWorkspace(ctx)), { permission: "workspace:read" });

  r.org.patch(
    "/workspaces/:id/settings",
    (ctx) => {
      const w = requireWorkspace(ctx);
      const before = settingsView(w);
      const b = ctx.body as Record<string, unknown>;
      const empty = (v: unknown) => v === null || (typeof v === "string" && v.trim() === "");
      if (b.timezone !== undefined) w.settings.timezone = empty(b.timezone) ? null : String(b.timezone);
      if (b.defaultLanguage !== undefined) w.settings.defaultLanguage = empty(b.defaultLanguage) ? null : String(b.defaultLanguage);
      if (b.color !== undefined) {
        if (!HEX.test(String(b.color))) throw badRequest("color must be #RRGGBB");
        w.color = String(b.color).toUpperCase();
      }
      if (b.icon !== undefined) w.icon = text(b.icon, 32, "icon");
      if (b.allowMemberInvites !== undefined) w.settings.allowMemberInvites = !!b.allowMemberInvites;
      if (b.preferences !== undefined) {
        if (typeof b.preferences !== "object" || b.preferences === null || Array.isArray(b.preferences)) throw badRequest("preferences must be an object");
        const prefs = { ...w.settings.preferences };
        for (const [k, v] of Object.entries(b.preferences as Record<string, unknown>)) {
          if (!PREFERENCE_KEY.test(k)) throw badRequest(`"${k}" is not a valid preference key`);
          if (v === null) delete prefs[k];
          else if (typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)) || (typeof v === "string" && v.length <= 500)) prefs[k] = v;
          else throw badRequest(`Preference "${k}" must be text (500 characters max), a number or true/false`);
        }
        if (Object.keys(prefs).length > 50) throw conflict("A workspace can store at most 50 preferences", "TOO_MANY_PREFERENCES");
        w.settings.preferences = prefs;
      }
      w.settings.updatedAt = nowIso();
      w.updatedAt = w.settings.updatedAt;
      const after = settingsView(w);
      logActivity(ctx, { category: "ORGANIZATION", action: "workspace.updated", description: `Updated settings of workspace ${w.name}`, target: { type: "workspace", id: w.id } });
      logAudit(ctx, {
        module: MODULE,
        action: "UPDATE",
        entityType: "WorkspaceSettings",
        entityId: w.id,
        oldValue: before as unknown as Record<string, unknown>,
        newValue: after as unknown as Record<string, unknown>,
      });
      return after;
    },
    { permission: "workspace:update" },
  );
}

interface SeedWorkspace {
  id: string;
  name: string;
  slug: string;
  description: string;
  color: string;
  icon: string;
  createdBy: string;
  createdDaysAgo: number;
  updatedDaysAgo: number;
  archivedDaysAgo?: number;
  timezone: string | null;
  defaultLanguage: string | null;
  allowMemberInvites: boolean;
  preferences: Record<string, PreferenceValue>;
  members: [string, string][];
}

const mockModule: MockModule = {
  name: "workspace",
  seed: (db) => {
    const rows = workspacesTable(db);
    const members = workspaceMembersTable(db);
    (seedData.workspaces as SeedWorkspace[]).forEach((s) => {
      rows.push({
        id: s.id,
        organizationId: DEMO_ORG_ID,
        name: s.name,
        slug: s.slug,
        description: s.description,
        status: s.archivedDaysAgo ? "ARCHIVED" : "ACTIVE",
        archivedAt: s.archivedDaysAgo ? daysAgo(s.archivedDaysAgo) : null,
        color: s.color,
        icon: s.icon,
        createdById: s.createdBy,
        createdAt: daysAgo(s.createdDaysAgo),
        updatedAt: daysAgo(s.updatedDaysAgo),
        settings: {
          timezone: s.timezone,
          defaultLanguage: s.defaultLanguage,
          allowMemberInvites: s.allowMemberInvites,
          preferences: s.preferences,
          updatedAt: daysAgo(s.updatedDaysAgo),
        },
      });
      s.members.forEach(([userId, role], i) =>
        members.push({ workspaceId: s.id, userId, role: role as WorkspaceRole, addedById: i === 0 ? null : s.createdBy, addedAt: daysAgo(s.createdDaysAgo - i * 3) }),
      );
    });
  },
  routes,
};

export { mockModule as module };
