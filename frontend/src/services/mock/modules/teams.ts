/**
 * Mock Teams module (`/organizations/:orgId/teams…`): list (search, department / member filter),
 * detail, create / update / delete and member management. The manager always stays a member.
 * Mirrors teams.service.ts of the API.
 */
import type { Team, TeamDetail } from "@/features/organization/teams/models/types";
import data from "../data/teams.json";
import { badRequest, daysAgo, MockHttpError, notFound, paginate, qs } from "../http";
import type { MockModule, OrgContext, Router } from "../router";
import { DEMO_ORG_ID } from "../core/seed";
import { logAudit } from "../core/logs";
import type { MockDb, TeamRow } from "../core/tables";
import { userSummary } from "../core/views";
import { assertActiveMembers, emit, idList, iso, membershipIn, newId, optionalText, requiredText, summary } from "./users/policy";

const MODULE = "Teams";

const memberRows = (db: MockDb, teamId: string) => db.teamMembers.filter((tm) => tm.teamId === teamId);

export function teamView(db: MockDb, t: TeamRow): Team {
  const dept = t.departmentId ? db.departments.find((d) => d.id === t.departmentId) : undefined;
  return {
    id: t.id,
    name: t.name,
    description: t.description,
    department: dept ? { id: dept.id, name: dept.name } : null,
    manager: userSummary(db, t.managerUserId),
    memberCount: memberRows(db, t.id).length,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

function detail(db: MockDb, t: TeamRow): TeamDetail {
  const members = memberRows(db, t.id)
    .sort((a, b) => a.addedAt.localeCompare(b.addedAt))
    .map((tm) => {
      const m = membershipIn(db, t.organizationId, tm.userId);
      return {
        ...summary(db, tm.userId),
        membershipId: m?.id ?? null,
        role: m?.role ?? null,
        status: m?.status ?? null,
        jobTitle: m?.jobTitle ?? null,
        isManager: tm.userId === t.managerUserId,
        addedAt: tm.addedAt,
      };
    });
  return { ...teamView(db, t), members };
}

function requireTeam(ctx: OrgContext, id: string): TeamRow {
  const t = ctx.db.teams.find((x) => x.id === id && x.organizationId === ctx.organizationId);
  if (!t) throw notFound("Team", "TEAM_NOT_FOUND");
  return t;
}

function assertNameFree(ctx: OrgContext, name: string, exceptId?: string) {
  const lower = name.toLowerCase();
  if (ctx.db.teams.some((t) => t.organizationId === ctx.organizationId && t.id !== exceptId && t.name.toLowerCase() === lower)) {
    throw new MockHttpError(409, "TEAM_EXISTS", `A team named "${name}" already exists`, { field: "name" });
  }
}

function assertDepartment(ctx: OrgContext, departmentId: string | null | undefined) {
  if (!departmentId) return;
  if (!ctx.db.departments.some((d) => d.id === departmentId && d.organizationId === ctx.organizationId)) {
    throw badRequest("Department not found", "DEPARTMENT_NOT_FOUND", { field: "departmentId" });
  }
}

const uniq = (ids: (string | null | undefined)[]) => [...new Set(ids.filter((id): id is string => !!id))];
const memberIds = (db: MockDb, teamId: string) => memberRows(db, teamId).map((tm) => tm.userId).sort();

function addMembers(db: MockDb, teamId: string, userIds: string[]) {
  const have = new Set(memberIds(db, teamId));
  const now = iso();
  for (const userId of userIds) if (!have.has(userId)) db.teamMembers.push({ teamId, userId, addedAt: now });
}

function setMembers(db: MockDb, teamId: string, userIds: string[]) {
  db.teamMembers = db.teamMembers.filter((tm) => tm.teamId !== teamId || userIds.includes(tm.userId));
  addMembers(db, teamId, userIds);
}

const auditRow = (db: MockDb, t: TeamRow) => ({
  id: t.id,
  name: t.name,
  description: t.description,
  departmentId: t.departmentId,
  managerUserId: t.managerUserId,
  memberIds: memberIds(db, t.id),
});

/** Runs a member change and logs it when the member list actually changed. */
function changeMembers(ctx: OrgContext, t: TeamRow, apply: () => void): TeamDetail {
  const before = memberIds(ctx.db, t.id);
  apply();
  const after = memberIds(ctx.db, t.id);
  if (before.join() !== after.join()) {
    t.updatedAt = iso();
    logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Team", entityId: t.id, oldValue: { id: t.id, memberIds: before }, newValue: { id: t.id, memberIds: after } });
    emit(ctx, "USER", "team.members_changed", `changed the members of team "${t.name}"`, { type: "team", id: t.id }, { count: after.length });
  }
  return detail(ctx.db, t);
}

function routes(r: Router) {
  r.org.get(
    "/teams",
    (ctx) => {
      const search = qs.str(ctx.query, "search")?.toLowerCase();
      const departmentId = qs.str(ctx.query, "departmentId");
      const userId = qs.str(ctx.query, "userId");
      const rows = ctx.db.teams
        .filter((t) => t.organizationId === ctx.organizationId)
        .filter((t) => !search || t.name.toLowerCase().includes(search) || (t.description ?? "").toLowerCase().includes(search))
        .filter((t) => !departmentId || (departmentId === "none" ? !t.departmentId : t.departmentId === departmentId))
        .filter((t) => !userId || ctx.db.teamMembers.some((tm) => tm.teamId === t.id && tm.userId === userId))
        .map((t) => teamView(ctx.db, t));
      const query = qs.str(ctx.query, "sort") ? ctx.query : { ...ctx.query, sort: "name", order: "asc" };
      return paginate(rows, query, {
        sorters: { name: (t) => t.name.toLowerCase(), createdAt: (t) => t.createdAt, updatedAt: (t) => t.updatedAt },
        defaultSort: "name",
      });
    },
    { permission: "team:read" },
  );

  r.org.get("/teams/:teamId", (ctx) => detail(ctx.db, requireTeam(ctx, ctx.params.teamId!)), { permission: "team:read" });

  r.org.post(
    "/teams",
    (ctx): Team => {
      const body = ctx.body as Record<string, unknown>;
      const name = requiredText(body.name, "name", 2, 80, "name");
      const description = optionalText(body.description, "description", 500) ?? null;
      const departmentId = body.departmentId ? String(body.departmentId) : null;
      const managerUserId = body.managerUserId ? String(body.managerUserId) : null;
      const ids = body.memberIds === undefined ? [] : idList(body.memberIds, "memberIds", { max: 500 });
      assertDepartment(ctx, departmentId);
      assertActiveMembers(ctx, [managerUserId, ...ids]);
      assertNameFree(ctx, name);
      const now = iso();
      const t: TeamRow = { id: newId("team"), organizationId: ctx.organizationId, name, description, departmentId, managerUserId, createdAt: now, updatedAt: now };
      ctx.db.teams.push(t);
      addMembers(ctx.db, t.id, uniq([...ids, managerUserId]));
      logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "Team", entityId: t.id, newValue: auditRow(ctx.db, t) });
      emit(ctx, "USER", "team.created", `created team "${t.name}"`, { type: "team", id: t.id });
      return teamView(ctx.db, t);
    },
    { permission: "team:create" },
  );

  r.org.patch(
    "/teams/:teamId",
    (ctx): Team => {
      const t = requireTeam(ctx, ctx.params.teamId!);
      const body = ctx.body as Record<string, unknown>;
      const before = auditRow(ctx.db, t);
      const name = body.name !== undefined ? requiredText(body.name, "name", 2, 80, "name") : undefined;
      const description = optionalText(body.description, "description", 500);
      const departmentId = body.departmentId === undefined ? undefined : body.departmentId ? String(body.departmentId) : null;
      const managerUserId = body.managerUserId === undefined ? undefined : body.managerUserId ? String(body.managerUserId) : null;
      const ids = body.memberIds === undefined ? undefined : idList(body.memberIds, "memberIds", { max: 500 });
      assertDepartment(ctx, departmentId);
      assertActiveMembers(ctx, [managerUserId, ...(ids ?? [])]);
      if (name !== undefined && name.toLowerCase() !== t.name.toLowerCase()) assertNameFree(ctx, name, t.id);
      if (name !== undefined) t.name = name;
      if (description !== undefined) t.description = description;
      if (departmentId !== undefined) t.departmentId = departmentId;
      if (managerUserId !== undefined) t.managerUserId = managerUserId;
      t.updatedAt = iso();
      if (ids) setMembers(ctx.db, t.id, uniq([...ids, t.managerUserId]));
      else if (managerUserId) addMembers(ctx.db, t.id, [managerUserId]);
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Team", entityId: t.id, oldValue: before, newValue: auditRow(ctx.db, t) });
      emit(ctx, "USER", "team.updated", `updated team "${t.name}"`, { type: "team", id: t.id });
      return teamView(ctx.db, t);
    },
    { permission: "team:update" },
  );

  r.org.put(
    "/teams/:teamId/members",
    (ctx) => {
      const t = requireTeam(ctx, ctx.params.teamId!);
      const ids = idList(ctx.body.userIds, "userIds", { max: 500 });
      assertActiveMembers(ctx, ids);
      return changeMembers(ctx, t, () => setMembers(ctx.db, t.id, uniq([...ids, t.managerUserId])));
    },
    { permission: "team:update" },
  );

  r.org.post(
    "/teams/:teamId/members",
    (ctx) => {
      const t = requireTeam(ctx, ctx.params.teamId!);
      const ids = idList(ctx.body.userIds, "userIds", { min: 1, max: 500 });
      assertActiveMembers(ctx, ids);
      return changeMembers(ctx, t, () => addMembers(ctx.db, t.id, ids));
    },
    { permission: "team:update" },
  );

  r.org.delete(
    "/teams/:teamId/members/:userId",
    (ctx) => {
      const t = requireTeam(ctx, ctx.params.teamId!);
      const userId = ctx.params.userId!;
      if (t.managerUserId === userId) throw badRequest("The team manager must stay a member. Assign another manager first.", "TEAM_MANAGER_REQUIRED");
      if (!memberIds(ctx.db, t.id).includes(userId)) throw notFound("Team member", "TEAM_MEMBER_NOT_FOUND");
      return changeMembers(ctx, t, () => {
        ctx.db.teamMembers = ctx.db.teamMembers.filter((tm) => !(tm.teamId === t.id && tm.userId === userId));
      });
    },
    { permission: "team:update" },
  );

  r.org.delete(
    "/teams/:teamId",
    (ctx) => {
      const t = requireTeam(ctx, ctx.params.teamId!);
      const before = auditRow(ctx.db, t);
      ctx.db.teamMembers = ctx.db.teamMembers.filter((tm) => tm.teamId !== t.id);
      ctx.db.teams = ctx.db.teams.filter((x) => x.id !== t.id);
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "Team", entityId: t.id, oldValue: before });
      emit(ctx, "USER", "team.deleted", `deleted team "${t.name}"`, { type: "team", id: t.id });
      return { success: true };
    },
    { permission: "team:delete" },
  );
}

interface SeedTeam {
  id: string;
  name: string;
  description: string;
  departmentId: string | null;
  managerUserId: string;
  members: string[];
  createdDaysAgo: number;
}

function seed(db: MockDb) {
  if (!db.organizations.some((o) => o.id === DEMO_ORG_ID)) return;
  for (const t of (data as { teams: SeedTeam[] }).teams) {
    if (db.teams.some((x) => x.id === t.id)) continue;
    db.teams.push({
      id: t.id,
      organizationId: DEMO_ORG_ID,
      name: t.name,
      description: t.description,
      departmentId: t.departmentId,
      managerUserId: t.managerUserId,
      createdAt: daysAgo(t.createdDaysAgo),
      updatedAt: daysAgo(Math.max(1, Math.floor(t.createdDaysAgo / 6))),
    });
    uniq([t.managerUserId, ...t.members])
      .filter((userId) => db.accounts.some((a) => a.id === userId))
      .forEach((userId, j) => db.teamMembers.push({ teamId: t.id, userId, addedAt: daysAgo(t.createdDaysAgo - 1 - j) }));
  }
}

const mockModule: MockModule = { name: "teams", seed, routes };

export { mockModule as module };
