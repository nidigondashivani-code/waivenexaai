/**
 * Mock Users module: the member directory (`/organizations/:orgId/users…`), the people lookup used
 * by every member picker, CSV import / export and the public invitation endpoints of /invite.
 * Mirrors backend/src/modules/organization/users (role hierarchy, last-owner rule,
 * error codes, response shapes).
 */
import type { SystemRole } from "@/shared/models/types";
import type { BulkResult, ImportRowResult, ImportSummary, InvitationPreview, Member, MemberDetail } from "@/features/organization/users/models/types";
import data from "../data/users.json";
import { badRequest, conflict, daysAgo, daysFromNow, file, forbidden, MockHttpError, notFound, paginate, prng, qs, toCsv, type Query } from "../http";
import type { MockModule, OrgContext, RequestContext, Router } from "../router";
import { findAccount, startSession } from "../auth-operations";
import { DEMO_ORG_ID } from "../core/seed";
import { ROLE_ORDER } from "../core/rbac";
import { logActivity, logAudit } from "../core/logs";
import type { AccountRow, MembershipRow, MockDb } from "../core/tables";
import { effectivePermissions, memberView } from "../core/views";
import { passwordStrength } from "./auth";
import { parseCsvObjects } from "./users/csv";
import { currentInvitation, findUsable, invitationTable, isPlaceholder, issueInvitation, type InvitationRow } from "./users/invitations";
import {
  activeOwners,
  assertBelongs,
  assertCanGrant,
  assertCanHandOut,
  assertCanManage,
  assertNotSelf,
  emit,
  errorBody,
  forgetAssignments,
  idList,
  iso,
  lastOwner,
  newId,
  optionalText,
  recordAssignments,
  requiredText,
  roleName,
  setCustomRoleIds,
  setUserTeams,
} from "./users/policy";

const MODULE = "Users";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_E164 = /^\+[1-9]\d{6,14}$/;
const IMPORT_MAX_ROWS = 500;

/* ── helpers ─────────────────────────────────────────────────────────── */

function requireMember(ctx: OrgContext, userId: string): MembershipRow {
  const m = ctx.db.memberships.find((x) => x.organizationId === ctx.organizationId && x.userId === userId);
  if (!m) throw notFound("User", "USER_NOT_FOUND");
  return m;
}

const accountOf = (db: MockDb, m: MembershipRow) => db.accounts.find((a) => a.id === m.userId)!;

/** Audit snapshot of a membership (no volatile login data). */
const memberAudit = (v: Member) => ({
  id: v.membershipId,
  userId: v.id,
  email: v.email,
  name: v.name,
  firstName: v.firstName,
  lastName: v.lastName,
  phone: v.phone,
  jobTitle: v.jobTitle,
  role: v.role,
  status: v.status,
  departmentId: v.department?.id ?? null,
  teamIds: v.teams.map((t) => t.id),
  customRoleIds: v.customRoles.map((r) => r.id),
});

const joinName = (first?: string | null, last?: string | null) => [first, last].filter(Boolean).join(" ").trim();

function splitName(name: string) {
  const parts = name.trim().split(/\s+/);
  return { firstName: parts[0] ?? name.trim(), lastName: parts.length > 1 ? parts.slice(1).join(" ") : null };
}

function parseRole(value: unknown, fallback: SystemRole = "MEMBER"): SystemRole {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value !== "string" || !(ROLE_ORDER as string[]).includes(value)) throw badRequest("Choose a valid role", "VALIDATION_FAILED", { field: "role" });
  return value as SystemRole;
}

function parseEmail(value: unknown): string {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!EMAIL.test(email) || email.length > 254) throw badRequest("Enter a valid email address", "VALIDATION_FAILED", { field: "email" });
  return email;
}

function parsePhone(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const s = String(value).trim();
  if (!PHONE_E164.test(s)) throw badRequest("phone must be in E.164 format, e.g. +919876543210", "VALIDATION_FAILED", { field: "phone" });
  return s;
}

function optionalName(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  return requiredText(value, field, 1, 60, field === "firstName" ? "first name" : "last name");
}

interface Placement {
  jobTitle: string | null;
  departmentId: string | null;
  teamIds: string[];
  customRoleIds: string[];
}

function parsePlacement(ctx: OrgContext, body: Record<string, unknown>): Placement {
  const departmentId = body.departmentId ? String(body.departmentId) : null;
  const teamIds = body.teamIds === undefined ? [] : idList(body.teamIds, "teamIds", { max: 50 });
  const customRoleIds = body.customRoleIds === undefined ? [] : idList(body.customRoleIds, "customRoleIds", { max: 50 });
  if (departmentId) assertBelongs(ctx, "department", [departmentId]);
  if (teamIds.length) assertBelongs(ctx, "team", teamIds);
  if (customRoleIds.length) {
    if (!ctx.can("member:update-role")) throw forbidden("Missing permission: member:update-role", "INSUFFICIENT_PERMISSIONS");
    assertBelongs(ctx, "role", customRoleIds);
    assertCanHandOut(ctx, customRoleIds);
  }
  return { jobTitle: optionalText(body.jobTitle, "jobTitle", 100) ?? null, departmentId, teamIds, customRoleIds };
}

function applyPlacement(ctx: OrgContext, m: MembershipRow, p: Placement) {
  if (p.teamIds.length) setUserTeams(ctx.db, ctx.organizationId, m.userId, p.teamIds);
  if (p.customRoleIds.length) setCustomRoleIds(ctx.db, m, p.customRoleIds);
}

function assertNotMember(ctx: OrgContext, userId: string) {
  const existing = ctx.db.memberships.find((m) => m.organizationId === ctx.organizationId && m.userId === userId);
  if (!existing) return;
  if (existing.status === "INVITED") throw conflict("This person already has a pending invitation. Resend it instead.", "ALREADY_INVITED");
  throw new MockHttpError(
    409,
    "MEMBER_EXISTS",
    existing.status === "DEACTIVATED"
      ? "This person is already in the organization (deactivated). Reactivate them instead."
      : "This person is already a member of the organization",
    { field: "email" },
  );
}

function newMembership(ctx: OrgContext, userId: string, role: SystemRole, p: Placement, status: "ACTIVE" | "INVITED"): MembershipRow {
  const now = iso();
  const m: MembershipRow = {
    id: newId("mem"),
    organizationId: ctx.organizationId,
    userId,
    role,
    status,
    jobTitle: p.jobTitle,
    departmentId: p.departmentId,
    customRoleIds: [],
    allow: [],
    deny: [],
    invitedById: ctx.user.id,
    invitationExpiresAt: null,
    joinedAt: status === "ACTIVE" ? now : null,
    deactivatedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  ctx.db.memberships.push(m);
  return m;
}

function newAccount(db: MockDb, fields: Partial<AccountRow> & { email: string; name: string }): AccountRow {
  const now = iso();
  const a: AccountRow = {
    id: newId("usr"),
    firstName: null,
    lastName: null,
    avatarUrl: null,
    phone: null,
    password: null,
    emailVerified: false,
    mfaEnabled: false,
    appRole: null,
    lastLoginAt: null,
    createdAt: now,
    updatedAt: now,
    ...fields,
  };
  db.accounts.push(a);
  return a;
}

/** Removes the person's organization-scoped records and the membership itself. */
function removeMembership(ctx: OrgContext, m: MembershipRow) {
  const { db, organizationId } = ctx;
  const orgTeams = new Set(db.teams.filter((t) => t.organizationId === organizationId).map((t) => t.id));
  db.teamMembers = db.teamMembers.filter((tm) => !(tm.userId === m.userId && orgTeams.has(tm.teamId)));
  forgetAssignments(db, organizationId, { userId: m.userId });
  const workspaces = Array.isArray(db.workspaces) ? (db.workspaces as { id: string; organizationId?: string }[]) : [];
  const orgWorkspaces = new Set(workspaces.filter((w) => w.organizationId === organizationId).map((w) => w.id));
  if (Array.isArray(db.workspaceMembers)) {
    const rows = db.workspaceMembers as { workspaceId?: string; userId?: string }[];
    db.workspaceMembers = rows.filter((r) => !(r.userId === m.userId && r.workspaceId && orgWorkspaces.has(r.workspaceId)));
  }
  db.memberships = db.memberships.filter((x) => x.id !== m.id);
  // Accounts created only to hold an invitation are deleted with their last membership.
  const a = db.accounts.find((x) => x.id === m.userId);
  if (a && isPlaceholder(a) && !db.memberships.some((x) => x.userId === a.id)) db.accounts = db.accounts.filter((x) => x.id !== a.id);
}

function touch(m: MembershipRow) {
  m.updatedAt = iso();
}

/** The uploaded file's text (Blob.text where available, FileReader otherwise). */
function readText(f: File): Promise<string> {
  if (typeof (f as Partial<File>).text === "function") return f.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(f);
  });
}

/* ── list / export ───────────────────────────────────────────────────── */

const SORTERS: Record<string, (m: Member) => string | number | null> = {
  name: (m) => m.name.toLowerCase(),
  email: (m) => m.email.toLowerCase(),
  role: (m) => ROLE_ORDER.includes(m.role) ? ROLE_ORDER.indexOf(m.role) : ROLE_ORDER.length,
  status: (m) => m.status,
  lastLoginAt: (m) => m.lastLoginAt,
  createdAt: (m) => m.createdAt,
  joinedAt: (m) => m.joinedAt,
};

function filtered(ctx: OrgContext, q: Query): Member[] {
  const status = qs.str(q, "status");
  const role = qs.str(q, "role");
  const departmentId = qs.str(q, "departmentId");
  const teamId = qs.str(q, "teamId");
  const customRoleId = qs.str(q, "customRoleId");
  const search = qs.str(q, "search")?.trim().toLowerCase();
  return ctx.db.memberships
    .filter(
      (m) =>
        m.organizationId === ctx.organizationId &&
        (!status || m.status === status) &&
        (!role || m.role === role) &&
        (!departmentId || m.departmentId === departmentId) &&
        (!customRoleId || m.customRoleIds.includes(customRoleId)),
    )
    .map((m) => memberView(ctx.db, m))
    .filter(
      (v) =>
        (!teamId || v.teams.some((t) => t.id === teamId)) &&
        (!search || [v.name, v.email, v.firstName, v.lastName].some((f) => f?.toLowerCase().includes(search))),
    );
}

/** Without `sort` the API orders by name ascending (whatever `order` says). */
const listQuery = (q: Query): Query => (qs.str(q, "sort") ? q : { ...q, sort: "name", order: "asc" });

/* ── invitation acceptance (shared by both accept routes) ────────────── */

function logAs(db: MockDb, a: AccountRow, organizationId: string): OrgContext {
  return {
    db,
    organizationId,
    actor: { type: "user", user: { id: a.id, name: a.name, email: a.email, avatarUrl: a.avatarUrl }, apiKeyId: null, label: a.email },
  } as unknown as OrgContext;
}

function activate(db: MockDb, inv: InvitationRow, m: MembershipRow, a: AccountRow) {
  const now = iso();
  inv.acceptedAt = now;
  m.status = "ACTIVE";
  m.joinedAt = now;
  m.invitationExpiresAt = null;
  m.updatedAt = now;
  a.emailVerified = true;
  a.updatedAt = now;
  const ctx = logAs(db, a, m.organizationId);
  logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Membership", entityId: m.id, oldValue: { status: "INVITED" }, newValue: { id: m.id, status: "ACTIVE", joinedAt: now } });
  logActivity(ctx, { category: "USER", action: "user.invitation_accepted", description: `${a.email} accepted their invitation`, target: { type: "user", id: a.id } });
}

const orgRef = (db: MockDb, organizationId: string) => {
  const o = db.organizations.find((x) => x.id === organizationId)!;
  return { id: o.id, name: o.name, slug: o.slug };
};

/* ── routes ──────────────────────────────────────────────────────────── */

function routes(r: Router) {
  r.org.get("/users", (ctx) => paginate(filtered(ctx, ctx.query), listQuery(ctx.query), { sorters: SORTERS, defaultSort: "name" }), { permission: "member:read" });

  /** People picker: active members by name / email, or `?ids=a,b` to resolve selected values. */
  r.org.get(
    "/users/lookup",
    (ctx) => {
      const ids = qs.list(ctx.query, "ids").slice(0, 100);
      const search = qs.str(ctx.query, "search")?.trim().slice(0, 100);
      const users = ctx.db.memberships
        .filter((m) => m.organizationId === ctx.organizationId && m.status === "ACTIVE" && (!ids.length || ids.includes(m.userId)))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((m) => accountOf(ctx.db, m))
        .filter((a) => a && (!search || a.name.toLowerCase().includes(search.toLowerCase()) || a.email.toLowerCase().includes(search.toLowerCase())))
        .slice(0, ids.length ? 100 : 50)
        .map((a) => ({ id: a.id, name: a.name, email: a.email, avatarUrl: a.avatarUrl }));
      return { users };
    },
    { permission: "member:read" },
  );

  r.org.get(
    "/users/export",
    (ctx) => {
      const rows = paginate(filtered(ctx, ctx.query), { ...listQuery(ctx.query), page: "1", pageSize: "10000" }, { sorters: SORTERS, defaultSort: "name", maxPageSize: 10_000 }).items;
      const csv = toCsv(
        ["First name", "Last name", "Name", "Email", "Phone", "Job title", "Role", "Custom roles", "Department", "Teams", "Status", "Last login", "Joined", "Added"],
        rows.map((v) => [
          v.firstName,
          v.lastName,
          v.name,
          v.email,
          v.phone,
          v.jobTitle,
          v.roleName,
          v.customRoles.map((x) => x.name).join("; "),
          v.department?.name,
          v.teams.map((t) => t.name).join("; "),
          v.status,
          v.lastLoginAt,
          v.joinedAt,
          v.createdAt,
        ]),
      );
      emit(ctx, "USER", "user.exported", `exported ${rows.length} member${rows.length === 1 ? "" : "s"} to CSV`, null, { count: rows.length });
      return file(`members-${new Date().toISOString().slice(0, 10)}.csv`, csv);
    },
    { permission: "member:export" },
  );

  r.org.get(
    "/users/:userId",
    (ctx): MemberDetail => {
      const m = requireMember(ctx, ctx.params.userId!);
      const { db } = ctx;
      const workspaces = Array.isArray(db.workspaces) ? (db.workspaces as { id: string; organizationId?: string; name?: string; slug?: string; status?: string }[]) : [];
      const wsMembers = Array.isArray(db.workspaceMembers) ? (db.workspaceMembers as { workspaceId?: string; userId?: string; role?: string }[]) : [];
      const inv = currentInvitation(db, m);
      const inviter = inv?.invitedById ? db.accounts.find((a) => a.id === inv.invitedById) : undefined;
      return {
        ...memberView(db, m),
        permissionOverrides: { allow: [...m.allow].sort(), deny: [...m.deny].sort() },
        effectivePermissions: m.status === "ACTIVE" ? effectivePermissions(db, m) : [],
        workspaces: wsMembers
          .filter((w) => w.userId === m.userId)
          .flatMap((w) => {
            const ws = workspaces.find((x) => x.id === w.workspaceId && x.organizationId === ctx.organizationId);
            return ws ? [{ id: ws.id, name: ws.name ?? "Workspace", slug: ws.slug ?? ws.id, status: ws.status ?? "ACTIVE", role: w.role ?? "MEMBER" }] : [];
          }),
        invitation: inv
          ? {
              id: inv.token,
              createdAt: inv.createdAt,
              expiresAt: inv.expiresAt,
              expired: inv.expiresAt <= iso(),
              invitedBy: inviter ? { id: inviter.id, name: inviter.name, email: inviter.email } : null,
            }
          : null,
      };
    },
    { permission: "member:read" },
  );

  /* invite / create / import */

  const invite = (ctx: OrgContext, body: Record<string, unknown>): Member => {
    const email = parseEmail(body.email);
    const role = parseRole(body.role);
    assertCanGrant(ctx, role);
    const placement = parsePlacement(ctx, body);
    const firstName = optionalName(body.firstName, "firstName");
    const lastName = optionalName(body.lastName, "lastName");
    const message = optionalText(body.message, "message", 500) ?? null;

    let a = findAccount(ctx.db, email);
    if (a) assertNotMember(ctx, a.id);
    else a = newAccount(ctx.db, { email, name: joinName(firstName, lastName) || email.split("@")[0]!, firstName: firstName ?? null, lastName: lastName ?? null });

    const m = newMembership(ctx, a.id, role, placement, "INVITED");
    applyPlacement(ctx, m, placement);
    const inv = issueInvitation(ctx.db, m, email, { invitedById: ctx.user.id, message });
    const view = memberView(ctx.db, m);
    logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "Membership", entityId: m.id, newValue: memberAudit(view) });
    emit(ctx, "USER", "user.invited", `invited ${email} as ${roleName(role)}`, { type: "user", id: a.id }, { inviteUrl: `/invite?token=${inv.token}`, expiresAt: inv.expiresAt });
    return view;
  };

  r.org.post("/users/invite", (ctx) => invite(ctx, ctx.body), { permission: "member:invite" });

  r.org.post(
    "/users",
    (ctx): Member => {
      const body = ctx.body as Record<string, unknown>;
      const email = parseEmail(body.email);
      const role = parseRole(body.role);
      assertCanGrant(ctx, role);
      const placement = parsePlacement(ctx, body);
      const firstName = requiredText(body.firstName, "firstName", 1, 60, "first name");
      const lastName = requiredText(body.lastName, "lastName", 1, 60, "last name");
      const phone = parsePhone(body.phone) ?? null;
      const password = typeof body.password === "string" && body.password !== "" ? body.password : null;
      if (password && !passwordStrength(password, email).valid) {
        throw badRequest("Use at least 8 characters with upper and lower case letters, a number and a symbol.", "WEAK_PASSWORD", { field: "password" });
      }

      const now = iso();
      const profile = {
        name: joinName(firstName, lastName),
        firstName,
        lastName,
        phone,
        ...(password ? { password, emailVerified: true } : {}),
      };
      let a = findAccount(ctx.db, email);
      let createdAccount = false;
      if (a) assertNotMember(ctx, a.id);
      if (!a) {
        a = newAccount(ctx.db, { email, ...profile });
        createdAccount = true;
      } else if (isPlaceholder(a)) {
        Object.assign(a, profile, { updatedAt: now });
        createdAccount = true;
      } else if (password) {
        throw new MockHttpError(409, "ACCOUNT_EXISTS", "This person already has an account; they keep their own password", { field: "password" });
      }

      const m = newMembership(ctx, a.id, role, placement, "ACTIVE");
      applyPlacement(ctx, m, placement);
      const view = memberView(ctx.db, m);
      logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "Membership", entityId: m.id, newValue: memberAudit(view) });
      emit(ctx, "USER", "user.created", `created user ${email}`, { type: "user", id: a.id }, { newAccount: createdAccount, passwordSet: !!password });
      return view;
    },
    { permission: "member:invite" },
  );

  r.org.post(
    "/users/import",
    async (ctx): Promise<ImportSummary> => {
      const csv = ctx.file ? await readText(ctx.file) : typeof ctx.body.csv === "string" ? ctx.body.csv : "";
      if (!csv.trim()) throw badRequest("Attach a CSV file", "CSV_EMPTY");
      const { headers, records } = parseCsvObjects(csv);
      if (!headers.includes("email")) throw badRequest('The CSV needs a header row with an "email" column', "CSV_INVALID");
      if (records.length === 0) throw badRequest("The CSV has no rows", "CSV_EMPTY");
      if (records.length > IMPORT_MAX_ROWS) throw badRequest(`Import at most ${IMPORT_MAX_ROWS} people at a time`, "CSV_TOO_LARGE");

      const deptByName = new Map(ctx.db.departments.filter((d) => d.organizationId === ctx.organizationId).map((d) => [d.name.trim().toLowerCase(), d.id]));
      const seen = new Set<string>();
      const results: ImportRowResult[] = [];
      const clip = (v: string | null | undefined, max: number) => {
        const s = (v ?? "").trim();
        return s ? s.slice(0, max) : undefined;
      };
      records.forEach((rec, i) => {
        const row = i + 2;
        const email = (rec.email ?? "").trim().toLowerCase();
        const fail = (code: string, message: string) => results.push({ row, email: email || null, status: "failed", code, message });
        if (!EMAIL.test(email) || email.length > 254) return fail("INVALID_EMAIL", "Not a valid email address");
        if (seen.has(email)) return results.push({ row, email, status: "skipped", code: "DUPLICATE_ROW", message: "Duplicate of an earlier row" });
        seen.add(email);
        const raw = (rec.role ?? "").trim().toLowerCase();
        const role = !raw ? "MEMBER" : ROLE_ORDER.find((x) => x.toLowerCase() === raw || roleName(x).toLowerCase() === raw || (x === "OWNER" && raw === "owner"));
        if (!role) return fail("INVALID_ROLE", `Unknown role "${rec.role}"`);
        let departmentId: string | undefined;
        if (rec.department) {
          departmentId = deptByName.get(rec.department.trim().toLowerCase());
          if (!departmentId) return fail("DEPARTMENT_NOT_FOUND", `No department named "${rec.department}"`);
        }
        const named = rec.name ? splitName(rec.name) : null;
        try {
          const view = invite(ctx, {
            email,
            role,
            firstName: clip(rec.firstname || named?.firstName, 60),
            lastName: clip(rec.lastname || named?.lastName || undefined, 60),
            departmentId,
            jobTitle: clip(rec.jobtitle || rec.title, 100) ?? null,
          });
          results.push({ row, email, status: "invited", userId: view.id });
        } catch (err) {
          const { code, message } = errorBody(err);
          if (code === "MEMBER_EXISTS" || code === "ALREADY_INVITED") results.push({ row, email, status: "skipped", code, message });
          else fail(code, message);
        }
      });
      const count = (s: ImportRowResult["status"]) => results.filter((x) => x.status === s).length;
      return { total: records.length, invited: count("invited"), skipped: count("skipped"), failed: count("failed"), results };
    },
    { permission: ["member:invite", "member:import"] },
  );

  /* edits */

  r.org.patch(
    "/users/:userId",
    (ctx): Member => {
      const m = requireMember(ctx, ctx.params.userId!);
      const a = accountOf(ctx.db, m);
      if (ctx.user.id !== m.userId) assertCanManage(ctx, m.role);
      const body = ctx.body as Record<string, unknown>;
      const before = memberView(ctx.db, m);
      const firstName = body.firstName !== undefined ? requiredText(body.firstName, "firstName", 1, 60, "first name") : undefined;
      const lastName = body.lastName !== undefined && body.lastName !== null ? requiredText(body.lastName, "lastName", 1, 60, "last name") : undefined;
      const phone = parsePhone(body.phone);
      const jobTitle = optionalText(body.jobTitle, "jobTitle", 100);
      const departmentId = body.departmentId === undefined ? undefined : body.departmentId ? String(body.departmentId) : null;
      if (departmentId) assertBelongs(ctx, "department", [departmentId]);

      if (firstName !== undefined) a.firstName = firstName;
      if (lastName !== undefined) a.lastName = lastName;
      if (firstName !== undefined || lastName !== undefined) a.name = joinName(a.firstName, a.lastName) || a.name;
      if (phone !== undefined) a.phone = phone;
      a.updatedAt = iso();
      if (jobTitle !== undefined) m.jobTitle = jobTitle;
      if (departmentId !== undefined) m.departmentId = departmentId;
      touch(m);
      const after = memberView(ctx.db, m);
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Membership", entityId: m.id, oldValue: memberAudit(before), newValue: memberAudit(after) });
      emit(ctx, "USER", "user.updated", `updated ${after.email}`, { type: "user", id: after.id });
      return after;
    },
    { permission: "member:update" },
  );

  r.org.patch(
    "/users/:userId/role",
    (ctx): Member => {
      const m = requireMember(ctx, ctx.params.userId!);
      if (ctx.membership.role !== "OWNER") throw forbidden("Only organization owners can change roles", "ROLE_HIERARCHY");
      if (!ctx.body.role) throw badRequest("Choose a role", "VALIDATION_FAILED", { field: "role" });
      const role = parseRole(ctx.body.role);
      const before = memberView(ctx.db, m);
      if (m.role === role) return before;
      assertCanManage(ctx, m.role);
      assertCanGrant(ctx, role);
      if (m.role === "OWNER" && m.status === "ACTIVE" && activeOwners(ctx.db, ctx.organizationId) <= 1) throw lastOwner("change their role");
      m.role = role;
      touch(m);
      for (const inv of invitationTable(ctx.db)) if (inv.membershipId === m.id && !inv.acceptedAt && !inv.revokedAt) inv.role = role;
      const after = memberView(ctx.db, m);
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Membership", entityId: m.id, oldValue: memberAudit(before), newValue: memberAudit(after) });
      emit(ctx, "USER", "user.role_changed", `changed the role of ${after.email} to ${after.roleName}`, { type: "user", id: after.id }, { previousRole: before.role, role });
      return after;
    },
    { permission: "member:update-role" },
  );

  r.org.put(
    "/users/:userId/roles",
    (ctx): Member => {
      const m = requireMember(ctx, ctx.params.userId!);
      const roleIds = idList(ctx.body.roleIds, "roleIds", { max: 50 });
      assertCanManage(ctx, m.role);
      assertBelongs(ctx, "role", roleIds);
      assertCanHandOut(ctx, roleIds, m.customRoleIds);
      const before = memberView(ctx.db, m);
      setCustomRoleIds(ctx.db, m, roleIds);
      touch(m);
      const after = memberView(ctx.db, m);
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Membership", entityId: m.id, oldValue: memberAudit(before), newValue: memberAudit(after) });
      emit(ctx, "USER", "user.role_changed", `changed the custom roles of ${after.email}`, { type: "user", id: after.id }, { customRoles: after.customRoles.map((x) => x.name) });
      return after;
    },
    { permission: "member:update-role" },
  );

  r.org.put(
    "/users/:userId/teams",
    (ctx): Member => {
      const m = requireMember(ctx, ctx.params.userId!);
      const teamIds = idList(ctx.body.teamIds, "teamIds", { max: 100 });
      if (ctx.user.id !== m.userId) assertCanManage(ctx, m.role);
      assertBelongs(ctx, "team", teamIds);
      const before = memberView(ctx.db, m);
      setUserTeams(ctx.db, ctx.organizationId, m.userId, teamIds);
      touch(m);
      const after = memberView(ctx.db, m);
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Membership", entityId: m.id, oldValue: memberAudit(before), newValue: memberAudit(after) });
      emit(ctx, "USER", "user.updated", `updated the teams of ${after.email}`, { type: "user", id: after.id }, { section: "teams" });
      return after;
    },
    { permission: "member:update" },
  );

  const deactivate = (ctx: OrgContext, userId: string): Member => {
    const m = requireMember(ctx, userId);
    assertNotSelf(ctx, userId, "deactivate");
    assertCanManage(ctx, m.role);
    const before = memberView(ctx.db, m);
    if (m.status === "DEACTIVATED") return before;
    if (m.status === "INVITED") throw badRequest("Revoke the pending invitation instead", "INVITATION_PENDING");
    if (m.role === "OWNER" && activeOwners(ctx.db, ctx.organizationId) <= 1) throw lastOwner("deactivate them");
    m.status = "DEACTIVATED";
    m.deactivatedAt = iso();
    touch(m);
    const after = memberView(ctx.db, m);
    logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Membership", entityId: m.id, oldValue: memberAudit(before), newValue: memberAudit(after) });
    emit(ctx, "USER", "user.deactivated", `deactivated ${after.email}`, { type: "user", id: after.id });
    return after;
  };

  r.org.post("/users/:userId/deactivate", (ctx) => deactivate(ctx, ctx.params.userId!), { permission: "member:update" });

  r.org.post(
    "/users/:userId/reactivate",
    (ctx): Member => {
      const m = requireMember(ctx, ctx.params.userId!);
      assertCanManage(ctx, m.role);
      const before = memberView(ctx.db, m);
      if (m.status !== "DEACTIVATED") return before;
      m.status = "ACTIVE";
      m.deactivatedAt = null;
      touch(m);
      const after = memberView(ctx.db, m);
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Membership", entityId: m.id, oldValue: memberAudit(before), newValue: memberAudit(after) });
      emit(ctx, "USER", "user.reactivated", `reactivated ${after.email}`, { type: "user", id: after.id });
      return after;
    },
    { permission: "member:update" },
  );

  r.org.post(
    "/users/bulk/deactivate",
    (ctx): { results: BulkResult[] } => {
      const userIds = idList(ctx.body.userIds, "userIds", { min: 1, max: 200 });
      return {
        results: userIds.map((userId) => {
          try {
            deactivate(ctx, userId);
            return { userId, ok: true };
          } catch (err) {
            return { userId, ok: false, ...errorBody(err) };
          }
        }),
      };
    },
    { permission: "member:update" },
  );

  r.org.delete(
    "/users/:userId",
    (ctx) => {
      const userId = ctx.params.userId!;
      const m = requireMember(ctx, userId);
      assertNotSelf(ctx, userId, "remove");
      assertCanManage(ctx, m.role);
      if (m.role === "OWNER" && m.status === "ACTIVE" && activeOwners(ctx.db, ctx.organizationId) <= 1) throw lastOwner("remove them");
      const before = memberView(ctx.db, m);
      // Department / team leadership is released.
      for (const d of ctx.db.departments) if (d.organizationId === ctx.organizationId && d.headUserId === userId) d.headUserId = null;
      for (const t of ctx.db.teams) if (t.organizationId === ctx.organizationId && t.managerUserId === userId) t.managerUserId = null;
      removeMembership(ctx, m);
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "Membership", entityId: m.id, oldValue: memberAudit(before) });
      emit(ctx, "USER", "user.removed", `removed ${before.email} from the organization`, { type: "user", id: userId });
      return { success: true };
    },
    { permission: "member:remove" },
  );

  r.org.post(
    "/users/:userId/password-reset",
    (ctx) => {
      const m = requireMember(ctx, ctx.params.userId!);
      assertCanManage(ctx, m.role);
      if (m.status !== "ACTIVE") throw badRequest("Only active members can be sent a password reset", "MEMBER_NOT_ACTIVE");
      const a = accountOf(ctx.db, m);
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "User", entityId: a.id, oldValue: { passwordResetRequested: false }, newValue: { id: a.id, passwordResetRequested: true } });
      emit(ctx, "SECURITY", "user.password_reset_sent", `sent a password reset to ${a.email}`, { type: "user", id: a.id });
      return { success: true, message: `A password reset link was sent to ${a.email}` };
    },
    { permission: "member:update" },
  );

  r.org.post(
    "/users/:userId/invitation/resend",
    (ctx) => {
      const m = requireMember(ctx, ctx.params.userId!);
      if (m.status !== "INVITED") throw badRequest("This person has already joined", "NOT_INVITED");
      assertCanManage(ctx, m.role);
      const a = accountOf(ctx.db, m);
      const inv = issueInvitation(ctx.db, m, a.email, { invitedById: ctx.user.id });
      touch(m);
      logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "Invitation", entityId: inv.id, newValue: { id: inv.id, email: a.email, role: m.role, expiresAt: inv.expiresAt } });
      emit(ctx, "USER", "user.invited", `invited ${a.email} as ${roleName(m.role)}`, { type: "user", id: a.id }, { resent: true, inviteUrl: `/invite?token=${inv.token}` });
      return { success: true, expiresAt: inv.expiresAt };
    },
    { permission: "member:invite" },
  );

  r.org.delete(
    "/users/:userId/invitation",
    (ctx) => {
      const m = requireMember(ctx, ctx.params.userId!);
      if (m.status !== "INVITED") throw badRequest("This person has already joined; remove them instead", "NOT_INVITED");
      assertCanManage(ctx, m.role);
      const before = memberView(ctx.db, m);
      const now = iso();
      for (const inv of invitationTable(ctx.db)) if (inv.membershipId === m.id && !inv.acceptedAt && !inv.revokedAt) inv.revokedAt = now;
      removeMembership(ctx, m);
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "Membership", entityId: m.id, oldValue: memberAudit(before) });
      emit(ctx, "USER", "user.invitation_revoked", `revoked the invitation for ${before.email}`, { type: "user", id: before.id });
      return { success: true };
    },
    { permission: "member:invite" },
  );

  /* ── public invitation endpoints (/invite page) ─────────────────────── */

  r.get(
    "/invitations/preview",
    ({ db, query }): InvitationPreview => {
      const { inv, membership } = findUsable(db, qs.str(query, "token") ?? "");
      const org = db.organizations.find((o) => o.id === membership.organizationId)!;
      const inviter = inv.invitedById ? db.accounts.find((a) => a.id === inv.invitedById) : undefined;
      const a = accountOf(db, membership);
      return {
        email: inv.email,
        role: inv.role,
        roleName: roleName(inv.role),
        departmentName: db.departments.find((d) => d.id === membership.departmentId)?.name ?? null,
        organization: { id: org.id, name: org.name, slug: org.slug, logoUrl: org.logoUrl, primaryColor: org.primaryColor },
        invitedBy: inviter ? { name: inviter.name } : null,
        expiresAt: inv.expiresAt,
        accountExists: !!a && !isPlaceholder(a),
      };
    },
    { public: true },
  );

  r.post("/invitations/accept", (ctx: RequestContext) => {
    const { inv, membership } = findUsable(ctx.db, String(ctx.body.token ?? ""));
    const user = ctx.user;
    if (user.id !== membership.userId || user.email.toLowerCase() !== inv.email.toLowerCase()) {
      throw forbidden(`This invitation was sent to ${inv.email}. Sign in with that account to accept it.`, "INVITATION_EMAIL_MISMATCH");
    }
    activate(ctx.db, inv, membership, user);
    return { success: true, organization: orgRef(ctx.db, membership.organizationId) };
  });

  r.post(
    "/invitations/accept-new",
    ({ db, body }) => {
      const { inv, membership } = findUsable(db, String(body.token ?? ""));
      const a = accountOf(db, membership);
      if (!isPlaceholder(a)) throw conflict("An account already exists for this email. Sign in to accept the invitation.", "ACCOUNT_EXISTS");
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name || name.length > 100) throw badRequest("Enter your name", "VALIDATION_FAILED", { field: "name" });
      const password = typeof body.password === "string" ? body.password : "";
      if (!passwordStrength(password, a.email).valid) {
        throw badRequest("Use at least 8 characters with upper and lower case letters, a number and a symbol.", "WEAK_PASSWORD");
      }
      const { firstName, lastName } = splitName(name);
      Object.assign(a, { name, firstName, lastName, password, updatedAt: iso() });
      activate(db, inv, membership, a);
      return { ...startSession(db, a, false), organization: orgRef(db, membership.organizationId) };
    },
    { public: true },
  );
}

/* ── seed ────────────────────────────────────────────────────────────── */

interface SeedPerson {
  id: string;
  first: string;
  last: string;
  title: string;
  dept: string;
  role: SystemRole;
  teams: string[];
  status?: "ACTIVE" | "INVITED" | "DEACTIVATED";
  joinedDaysAgo?: number;
  lastLoginDaysAgo?: number;
  deactivatedDaysAgo?: number;
  invitedDaysAgo?: number;
  invitationExpiresInDays?: number;
  invitedBy?: string;
  mfa?: boolean;
  phone?: string;
}

const SEED = data as unknown as { people: SeedPerson[]; invitationMessages: Record<string, string> };

function seed(db: MockDb) {
  if (!db.organizations.some((o) => o.id === DEMO_ORG_ID)) return;
  const rand = prng(1207);
  for (const p of SEED.people) {
    if (db.accounts.some((a) => a.id === p.id)) continue;
    const status = p.status ?? "ACTIVE";
    const invited = status === "INVITED";
    const joined = daysAgo(p.joinedDaysAgo ?? 100);
    const email = `${p.first}.${p.last}`.toLowerCase().replace(/[^a-z.]/g, "") + "@waivenexa.ai";
    db.accounts.push({
      id: p.id,
      email,
      name: `${p.first} ${p.last}`,
      firstName: p.first,
      lastName: p.last,
      avatarUrl: null,
      phone: p.phone ?? null,
      password: invited ? null : "Admin@123",
      emailVerified: !invited,
      mfaEnabled: !!p.mfa,
      appRole: null,
      lastLoginAt: invited ? null : status === "DEACTIVATED" ? daysAgo((p.deactivatedDaysAgo ?? 30) + 2) : daysAgo(p.lastLoginDaysAgo ?? 1, rand.int(0, 9)),
      createdAt: invited ? daysAgo(p.invitedDaysAgo ?? 1) : joined,
      updatedAt: daysAgo(rand.int(1, 20)),
    });
    db.memberships.push({
      id: `mem_${p.id.slice(4)}`,
      organizationId: DEMO_ORG_ID,
      userId: p.id,
      role: p.role,
      status,
      jobTitle: p.title,
      departmentId: p.dept,
      customRoleIds: [],
      allow: [],
      deny: [],
      invitedById: p.invitedBy ?? rand.pick(["usr_aarav", "usr_priya", "usr_rohan"]),
      invitationExpiresAt: invited ? daysFromNow(p.invitationExpiresInDays ?? 7) : null,
      joinedAt: invited ? null : joined,
      deactivatedAt: status === "DEACTIVATED" ? daysAgo(p.deactivatedDaysAgo ?? 30) : null,
      createdAt: invited ? daysAgo(p.invitedDaysAgo ?? 1) : joined,
      updatedAt: daysAgo(rand.int(1, 20)),
    });
    p.teams.forEach((teamId, j) => {
      if (db.teams.some((t) => t.id === teamId)) db.teamMembers.push({ teamId, userId: p.id, addedAt: daysAgo(Math.max(1, (p.joinedDaysAgo ?? 100) - 1 - j)) });
    });
  }
  // A link for every pending invitation of the demo organization.
  for (const m of db.memberships.filter((x) => x.organizationId === DEMO_ORG_ID && x.status === "INVITED")) {
    const email = db.accounts.find((a) => a.id === m.userId)?.email ?? "";
    issueInvitation(db, m, email, {
      invitedById: m.invitedById,
      message: SEED.invitationMessages[m.userId] ?? null,
      createdAt: m.createdAt,
      expiresAt: m.invitationExpiresAt ?? undefined,
    });
  }
  // Custom-role assignment times for the seeded assignments.
  for (const m of db.memberships.filter((x) => x.organizationId === DEMO_ORG_ID && x.customRoleIds.length)) {
    recordAssignments(db, DEMO_ORG_ID, m.userId, m.customRoleIds, daysAgo(rand.int(20, 180)));
  }
}

const mockModule: MockModule = { name: "users", seed, routes };

export { mockModule as module };
