/**
 * Mock Departments module (`/organizations/:orgId/departments…`): list / detail / create / update /
 * delete and the member list. A department's members are the memberships whose departmentId points
 * at it; the head always stays a member. Mirrors departments.service.ts of the API.
 */
import type { Department, DepartmentDetail } from "@/features/organization/departments/models/types";
import { conflict, notFound, paginate, qs } from "../http";
import type { MockModule, OrgContext, Router } from "../router";
import { logAudit } from "../core/logs";
import type { DepartmentRow, MockDb } from "../core/tables";
import { userSummary } from "../core/views";
import { assertActiveMembers, emit, idList, iso, newId, optionalText, requiredText, summary } from "./users/policy";

const MODULE = "Departments";

export function departmentView(db: MockDb, d: DepartmentRow): Department {
  return {
    id: d.id,
    name: d.name,
    description: d.description,
    head: userSummary(db, d.headUserId),
    memberCount: db.memberships.filter((m) => m.organizationId === d.organizationId && m.departmentId === d.id && m.status === "ACTIVE").length,
    teamCount: db.teams.filter((t) => t.organizationId === d.organizationId && t.departmentId === d.id).length,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

function detail(db: MockDb, d: DepartmentRow): DepartmentDetail {
  const members = db.memberships
    .filter((m) => m.organizationId === d.organizationId && m.departmentId === d.id && m.status !== "DEACTIVATED")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((m) => ({ ...summary(db, m.userId), membershipId: m.id, role: m.role, status: m.status, jobTitle: m.jobTitle }));
  return { ...departmentView(db, d), members };
}

function requireDept(ctx: OrgContext, id: string): DepartmentRow {
  const d = ctx.db.departments.find((x) => x.id === id && x.organizationId === ctx.organizationId);
  if (!d) throw notFound("Department", "DEPARTMENT_NOT_FOUND");
  return d;
}

function assertNameFree(ctx: OrgContext, name: string, exceptId?: string) {
  const lower = name.toLowerCase();
  if (ctx.db.departments.some((d) => d.organizationId === ctx.organizationId && d.id !== exceptId && d.name.toLowerCase() === lower)) {
    throw conflict(`A department named "${name}" already exists`, "DEPARTMENT_EXISTS");
  }
}

const memberIdsOf = (db: MockDb, d: DepartmentRow) =>
  db.memberships.filter((m) => m.organizationId === d.organizationId && m.departmentId === d.id).map((m) => m.userId).sort();

/** Replaces the member list (people removed are left without a department). */
function setMembers(db: MockDb, d: DepartmentRow, userIds: string[]) {
  const now = iso();
  for (const m of db.memberships) {
    if (m.organizationId !== d.organizationId) continue;
    if (m.departmentId === d.id && !userIds.includes(m.userId)) {
      m.departmentId = null;
      m.updatedAt = now;
    } else if (userIds.includes(m.userId) && m.departmentId !== d.id) {
      m.departmentId = d.id;
      m.updatedAt = now;
    }
  }
}

function addMembers(db: MockDb, d: DepartmentRow, userIds: string[]) {
  const now = iso();
  for (const m of db.memberships) {
    if (m.organizationId === d.organizationId && userIds.includes(m.userId) && m.departmentId !== d.id) {
      m.departmentId = d.id;
      m.updatedAt = now;
    }
  }
}

const auditRow = (db: MockDb, d: DepartmentRow) => ({ id: d.id, name: d.name, description: d.description, headUserId: d.headUserId, memberIds: memberIdsOf(db, d) });

function routes(r: Router) {
  r.org.get(
    "/departments",
    (ctx) => {
      const search = qs.str(ctx.query, "search")?.toLowerCase();
      const rows = ctx.db.departments
        .filter((d) => d.organizationId === ctx.organizationId)
        .filter((d) => !search || d.name.toLowerCase().includes(search) || (d.description ?? "").toLowerCase().includes(search))
        .map((d) => departmentView(ctx.db, d));
      const query = qs.str(ctx.query, "sort") ? ctx.query : { ...ctx.query, sort: "name", order: "asc" };
      return paginate(rows, query, {
        sorters: { name: (d) => d.name.toLowerCase(), createdAt: (d) => d.createdAt, updatedAt: (d) => d.updatedAt },
        defaultSort: "name",
      });
    },
    { permission: "department:read" },
  );

  r.org.get("/departments/:departmentId", (ctx) => detail(ctx.db, requireDept(ctx, ctx.params.departmentId!)), { permission: "department:read" });

  r.org.post(
    "/departments",
    (ctx): Department => {
      const body = ctx.body as Record<string, unknown>;
      const name = requiredText(body.name, "name", 2, 80, "name");
      const description = optionalText(body.description, "description", 500) ?? null;
      const headUserId = body.headUserId ? String(body.headUserId) : null;
      const memberIds = body.memberIds === undefined ? [] : idList(body.memberIds, "memberIds", { max: 500 });
      assertActiveMembers(ctx, [headUserId, ...memberIds]);
      assertNameFree(ctx, name);
      const now = iso();
      const d: DepartmentRow = { id: newId("dep"), organizationId: ctx.organizationId, name, description, headUserId, createdAt: now, updatedAt: now };
      ctx.db.departments.push(d);
      addMembers(ctx.db, d, [...new Set([...memberIds, ...(headUserId ? [headUserId] : [])])]);
      logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "Department", entityId: d.id, newValue: auditRow(ctx.db, d) });
      emit(ctx, "USER", "department.created", `created department "${d.name}"`, { type: "department", id: d.id });
      return departmentView(ctx.db, d);
    },
    { permission: "department:create" },
  );

  r.org.patch(
    "/departments/:departmentId",
    (ctx): Department => {
      const d = requireDept(ctx, ctx.params.departmentId!);
      const body = ctx.body as Record<string, unknown>;
      const before = auditRow(ctx.db, d);
      const name = body.name !== undefined ? requiredText(body.name, "name", 2, 80, "name") : undefined;
      const description = optionalText(body.description, "description", 500);
      const headUserId = body.headUserId === undefined ? undefined : body.headUserId ? String(body.headUserId) : null;
      const memberIds = body.memberIds === undefined ? undefined : idList(body.memberIds, "memberIds", { max: 500 });
      assertActiveMembers(ctx, [headUserId, ...(memberIds ?? [])]);
      if (name !== undefined && name.toLowerCase() !== d.name.toLowerCase()) assertNameFree(ctx, name, d.id);
      if (name !== undefined) d.name = name;
      if (description !== undefined) d.description = description;
      if (headUserId !== undefined) d.headUserId = headUserId;
      d.updatedAt = iso();
      if (memberIds) setMembers(ctx.db, d, [...new Set([...memberIds, ...(d.headUserId ? [d.headUserId] : [])])]);
      else if (headUserId) addMembers(ctx.db, d, [headUserId]);
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Department", entityId: d.id, oldValue: before, newValue: auditRow(ctx.db, d) });
      emit(ctx, "USER", "department.updated", `updated department "${d.name}"`, { type: "department", id: d.id });
      return departmentView(ctx.db, d);
    },
    { permission: "department:update" },
  );

  r.org.put(
    "/departments/:departmentId/members",
    (ctx): DepartmentDetail => {
      const d = requireDept(ctx, ctx.params.departmentId!);
      const userIds = idList(ctx.body.userIds, "userIds", { max: 1000 });
      assertActiveMembers(ctx, userIds);
      const before = memberIdsOf(ctx.db, d);
      const next = [...new Set([...userIds, ...(d.headUserId ? [d.headUserId] : [])])];
      setMembers(ctx.db, d, next);
      d.updatedAt = iso();
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Department", entityId: d.id, oldValue: { id: d.id, memberIds: before }, newValue: { id: d.id, memberIds: memberIdsOf(ctx.db, d) } });
      emit(ctx, "USER", "department.members_changed", `changed the members of department "${d.name}"`, { type: "department", id: d.id }, { count: next.length });
      return detail(ctx.db, d);
    },
    { permission: "department:update" },
  );

  r.org.delete(
    "/departments/:departmentId",
    (ctx) => {
      const d = requireDept(ctx, ctx.params.departmentId!);
      const before = auditRow(ctx.db, d);
      // Members and teams are kept, just unassigned (ON DELETE SET NULL).
      for (const m of ctx.db.memberships) if (m.organizationId === ctx.organizationId && m.departmentId === d.id) m.departmentId = null;
      for (const t of ctx.db.teams) if (t.organizationId === ctx.organizationId && t.departmentId === d.id) t.departmentId = null;
      ctx.db.departments = ctx.db.departments.filter((x) => x.id !== d.id);
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "Department", entityId: d.id, oldValue: before });
      emit(ctx, "USER", "department.deleted", `deleted department "${d.name}"`, { type: "department", id: d.id });
      return { success: true };
    },
    { permission: "department:delete" },
  );
}

const mockModule: MockModule = { name: "departments", routes };

export { mockModule as module };
