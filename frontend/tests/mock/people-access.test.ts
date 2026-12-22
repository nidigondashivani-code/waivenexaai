import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Paginated } from "@/shared/models/types";
import type { BulkResult, ImportSummary, InvitationPreview, Member, MemberDetail } from "@/features/organization/users/models/types";
import type { Department, DepartmentDetail } from "@/features/organization/departments/models/types";
import type { Team, TeamDetail } from "@/features/organization/teams/models/types";
import type { CustomRole, RoleMember, RolesResponse, SystemRoleInfo } from "@/features/foundation/roles/models/types";
import type { CustomPermission, EffectivePermissions, PermissionCatalog, PermissionMatrix } from "@/features/foundation/permissions/models/types";
import type { AuthResponse, MeResponse } from "@/services/api/types";
import { mockDownload, mockRequest } from "@/services/mock";
import { signIn } from "@/services/mock/auth";
import { call, failure, ORG, signInAs } from "./helpers";

const lastAudit = async (module: string) => (await import("@/services/mock/db")).getDb().audit.find((a) => a.module === module);
/** Runs a download route and returns the CSV text. */
async function download(path: string): Promise<string> {
  let blob: Blob | undefined;
  URL.createObjectURL = ((b: Blob) => ((blob = b), "blob:mock")) as typeof URL.createObjectURL;
  URL.revokeObjectURL = () => {};
  // jsdom cannot navigate to blob URLs. Verify the download click and inspect the CSV below.
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  try {
    await mockDownload(path, "export.csv");
    expect(click).toHaveBeenCalledOnce();
  } finally {
    click.mockRestore();
  }
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob!);
  });
}
const lastActivity = async () => (await import("@/services/mock/db")).getDb().activity[0];

describe("mock users", () => {
  beforeEach(() => signInAs("admin"));

  it("lists, filters, searches, sorts and paginates members", async () => {
    const page = await call<Paginated<Member>>("GET", `${ORG}/users?page=1&pageSize=10`);
    expect(page.total).toBeGreaterThan(30);
    expect(page.items).toHaveLength(10);
    expect(page.pageCount).toBeGreaterThan(3);
    const names = page.items.map((m) => m.name);
    expect([...names].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))).toEqual(names);

    const invited = await call<Paginated<Member>>("GET", `${ORG}/users?status=INVITED`);
    expect(invited.items.every((m) => m.status === "INVITED")).toBe(true);
    expect(invited.total).toBe(4);

    const eng = await call<Paginated<Member>>("GET", `${ORG}/users?departmentId=dep_eng&role=MEMBER`);
    expect(eng.items.every((m) => m.department?.id === "dep_eng" && m.role === "MEMBER")).toBe(true);

    const team = await call<Paginated<Member>>("GET", `${ORG}/users?teamId=team_support`);
    expect(team.items.map((m) => m.id)).toContain("usr_ananya");

    const custom = await call<Paginated<Member>>("GET", `${ORG}/users?customRoleId=role_finance`);
    expect(custom.items.map((m) => m.id)).toEqual(["usr_rahul"]);

    const search = await call<Paginated<Member>>("GET", `${ORG}/users?search=kulkarni`);
    expect(search.items[0]?.email).toBe("sneha.kulkarni@waivenexa.ai");

    const byLogin = await call<Paginated<Member>>("GET", `${ORG}/users?sort=role&order=asc&pageSize=3`);
    expect(byLogin.items[0]?.role).toBe("OWNER");
  });

  it("returns member detail with overrides, permissions and invitation", async () => {
    const kavya = await call<MemberDetail>("GET", `${ORG}/users/usr_kavya`);
    expect(kavya.permissionOverrides.allow).toEqual(["webhook:read"]);
    expect(kavya.effectivePermissions).toContain("webhook:read");
    expect(Array.isArray(kavya.workspaces)).toBe(true);
    expect(kavya.invitation).toBeNull();

    const olivia = await call<MemberDetail>("GET", `${ORG}/users/usr_olivia`);
    expect(olivia.invitation?.id).toBe("wn-invite-mem_olivia");
    expect(olivia.invitation?.expired).toBe(false);
    const maria = await call<MemberDetail>("GET", `${ORG}/users/usr_maria`);
    expect(maria.invitation?.expired).toBe(true);
    expect((await failure(call("GET", `${ORG}/users/nobody`))).code).toBe("USER_NOT_FOUND");
  });

  it("looks up active members for pickers", async () => {
    const { users } = await call<{ users: { id: string; name: string }[] }>("GET", `${ORG}/users/lookup?search=pri`);
    expect(users.map((u) => u.id)).toContain("usr_priya");
    const byIds = await call<{ users: { id: string }[] }>("GET", `${ORG}/users/lookup?ids=usr_arjun,usr_olivia`);
    expect(byIds.users.map((u) => u.id)).toEqual(["usr_arjun"]);
  });

  it("invites, resends and revokes; the invitee accepts with a new account", async () => {
    signInAs("superadmin");
    const m = await call<Member>("POST", `${ORG}/users/invite`, { email: "New.Hire@waivenexa.ai", role: "MEMBER", firstName: "New", lastName: "Hire", departmentId: "dep_cs", teamIds: ["team_support"] });
    expect((await failure(call("POST", `${ORG}/users/invite`, { email: "legacy@example.org", role: "MANAGER" }))).code).toBe("VALIDATION_FAILED");
    expect(m.status).toBe("INVITED");
    expect(m.email).toBe("new.hire@waivenexa.ai");
    expect(m.teams.map((t) => t.id)).toEqual(["team_support"]);
    expect((await lastAudit("Users"))?.action).toBe("CREATE");
    expect((await lastActivity())?.action).toBe("user.invited");

    expect((await failure(call("POST", `${ORG}/users/invite`, { email: "new.hire@waivenexa.ai", role: "MEMBER" }))).code).toBe("ALREADY_INVITED");
    expect((await failure(call("POST", `${ORG}/users/invite`, { email: "arjun.reddy@waivenexa.ai", role: "MEMBER" }))).code).toBe("MEMBER_EXISTS");
    expect((await failure(call("POST", `${ORG}/users/invite`, { email: "x@y.com", role: "ADMIN" }))).code).toBe("VALIDATION_FAILED");

    const resent = await call<{ expiresAt: string }>("POST", `${ORG}/users/${m.id}/invitation/resend`);
    expect(resent.expiresAt).toBeTruthy();
    const detail = await call<MemberDetail>("GET", `${ORG}/users/${m.id}`);
    const token = detail.invitation!.id;
    expect(token.length).toBeGreaterThanOrEqual(20);
    // The first link stopped working.
    expect((await failure(mockRequest("GET", `/invitations/preview?token=wn-invite-${m.membershipId}`))).code).toBe("INVITATION_REVOKED");

    localStorage.clear(); // signed out
    const preview = await mockRequest<InvitationPreview>("GET", `/invitations/preview?token=${token}`);
    expect(preview).toMatchObject({ email: "new.hire@waivenexa.ai", role: "MEMBER", accountExists: false });
    expect(preview.organization.name).toBe("GAVOX AI Technologies");
    expect((await failure(mockRequest("POST", "/invitations/accept-new", { token, name: "New Hire", password: "weak" }))).code).toBe("WEAK_PASSWORD");
    const auth = await mockRequest<AuthResponse & { organization: { id: string } }>("POST", "/invitations/accept-new", { token, name: "Nova Hire", password: "Str0ng!Passw0rd" });
    expect(auth.user.email).toBe("new.hire@waivenexa.ai");
    expect(auth.organization.id).toBe("org_waivenexa");
    const me = await mockRequest<MeResponse>("GET", "/auth/me");
    expect(me.memberships[0]?.role).toBe("MEMBER");
    expect((await failure(mockRequest("GET", `/invitations/preview?token=${token}`))).code).toBe("INVITATION_ACCEPTED");
    expect(signIn("new.hire@waivenexa.ai", "Str0ng!Passw0rd", true).ok).toBe(true);
  });

  it("revokes an invitation and rejects unknown / expired tokens", async () => {
    signInAs("superadmin");
    await call("DELETE", `${ORG}/users/usr_farhan/invitation`);
    expect((await failure(call("GET", `${ORG}/users/usr_farhan`))).status).toBe(404);
    expect((await failure(mockRequest("GET", "/invitations/preview?token=wn-invite-mem_farhan"))).code).toBe("INVITATION_REVOKED");
    expect((await failure(mockRequest("GET", "/invitations/preview?token=wn-invite-mem_maria"))).code).toBe("INVITATION_EXPIRED");
    expect((await failure(mockRequest("GET", "/invitations/preview?token=not-a-real-token-at-all"))).code).toBe("INVITATION_INVALID");
    // The bare membership id works as a token too.
    expect((await mockRequest<InvitationPreview>("GET", "/invitations/preview?token=mem_olivia")).email).toBe("olivia.chen@waivenexa.ai");
  });

  it("accepts an invitation as the signed-in invitee", async () => {
    signInAs("superadmin");
    const m = await call<Member>("POST", `${ORG}/users/invite`, { email: "aarav@personal.dev", role: "MEMBER" });
    const token = (await call<MemberDetail>("GET", `${ORG}/users/${m.id}`)).invitation!.id;
    expect((await failure(call("POST", "/invitations/accept", { token }))).code).toBe("INVITATION_EMAIL_MISMATCH");
  });

  it("creates users with a password who can sign in", async () => {
    signInAs("superadmin");
    const m = await call<Member>("POST", `${ORG}/users`, { email: "zoe@waivenexa.ai", firstName: "Zoe", lastName: "Mathew", role: "MEMBER", phone: "+919811122233", password: "Welcome@2026!", customRoleIds: ["role_support_lead"] });
    expect(m).toMatchObject({ status: "ACTIVE", name: "Zoe Mathew", phone: "+919811122233" });
    expect(m.customRoles.map((r) => r.id)).toEqual(["role_support_lead"]);
    expect(signIn("zoe@waivenexa.ai", "Welcome@2026!", true).ok).toBe(true);
  });

  it("edits, changes roles, custom roles, teams, deactivates and removes", async () => {
    const updated = await call<Member>("PATCH", `${ORG}/users/usr_arjun`, { firstName: "Arjun K", jobTitle: "Staff Engineer", departmentId: "dep_ops" });
    expect(updated).toMatchObject({ name: "Arjun K Reddy", jobTitle: "Staff Engineer", department: { id: "dep_ops", name: "IT & Operations" } });

    signInAs("superadmin");
    const promoted = await call<Member>("PATCH", `${ORG}/users/usr_arjun/role`, { role: "OWNER" });
    expect(promoted.role).toBe("OWNER");
    const restored = await call<Member>("PATCH", `${ORG}/users/usr_arjun/role`, { role: "MEMBER" });
    expect(restored.roleName).toBe("Employee");
    signInAs("admin");
    expect((await failure(call("PATCH", `${ORG}/users/usr_arjun/role`, { role: "OWNER" }))).code).toBe("ROLE_HIERARCHY");
    expect((await failure(call("PATCH", `${ORG}/users/usr_aarav/role`, { role: "MEMBER" }))).code).toBe("ROLE_HIERARCHY");

    const roles = await call<Member>("PUT", `${ORG}/users/usr_arjun/roles`, { roleIds: ["role_finance"] });
    expect(roles.customRoles.map((r) => r.name)).toEqual(["Finance"]);
    const teams = await call<Member>("PUT", `${ORG}/users/usr_arjun/teams`, { teamIds: ["team_secops"] });
    expect(teams.teams.map((t) => t.id)).toEqual(["team_secops"]);

    const off = await call<Member>("POST", `${ORG}/users/usr_arjun/deactivate`);
    expect(off.status).toBe("DEACTIVATED");
    expect((await call<Member>("POST", `${ORG}/users/usr_arjun/reactivate`)).status).toBe("ACTIVE");
    expect((await failure(call("POST", `${ORG}/users/usr_priya/deactivate`))).code).toBe("CANNOT_MODIFY_SELF");
    expect((await failure(call("POST", `${ORG}/users/usr_olivia/deactivate`))).code).toBe("INVITATION_PENDING");

    const bulk = await call<{ results: BulkResult[] }>("POST", `${ORG}/users/bulk/deactivate`, { userIds: ["usr_kavya", "usr_aarav"] });
    expect(bulk.results).toEqual([{ userId: "usr_kavya", ok: true }, expect.objectContaining({ userId: "usr_aarav", ok: false, code: "ROLE_HIERARCHY" })]);

    expect((await call<{ message: string }>("POST", `${ORG}/users/usr_neha/password-reset`)).message).toContain("neha.gupta@waivenexa.ai");

    await call("DELETE", `${ORG}/users/usr_vikram`);
    expect((await failure(call("GET", `${ORG}/users/usr_vikram`))).status).toBe(404);
    const eng = await call<DepartmentDetail>("GET", `${ORG}/departments/dep_eng`);
    expect(eng.head).toBeNull();
  });

  it("keeps the last owner", async () => {
    signInAs("superadmin");
    expect((await failure(call("PATCH", `${ORG}/users/usr_aarav/role`, { role: "MEMBER" }))).code).toBe("LAST_OWNER");
    expect((await failure(call("DELETE", `${ORG}/users/usr_aarav`))).code).toBe("CANNOT_MODIFY_SELF");
    const promoted = await call<Member>("PATCH", `${ORG}/users/usr_priya/role`, { role: "OWNER" });
    expect(promoted.role).toBe("OWNER");
    expect((await call<Member>("PATCH", `${ORG}/users/usr_aarav/role`, { role: "MEMBER" })).role).toBe("MEMBER");
  });

  it("imports CSV and exports CSV", async () => {
    signInAs("superadmin");
    const csv = "Email,First name,Last name,Role,Department,Job title\r\nasha@waivenexa.ai,Asha,Kumar,Employee,Sales,AE\r\nasha@waivenexa.ai,,,,,\r\nbad-email,,,,,\r\narjun.reddy@waivenexa.ai,,,,,\r\nx@waivenexa.ai,,,Pilot,,\r\ny@waivenexa.ai,,,,Nowhere,\r\n";
    const form = new FormData();
    form.append("file", new File([csv], "people.csv", { type: "text/csv" }));
    const summary = await call<ImportSummary>("POST", `${ORG}/users/import`, form);
    expect(summary).toMatchObject({ total: 6, invited: 1, skipped: 2, failed: 3 });
    expect(summary.results.map((r) => r.code ?? r.status)).toEqual(["invited", "DUPLICATE_ROW", "INVALID_EMAIL", "MEMBER_EXISTS", "INVALID_ROLE", "DEPARTMENT_NOT_FOUND"]);

    const csvOut = await download(`${ORG}/users/export?status=INVITED`);
    expect(csvOut.slice(0, 60)).toContain("First name,Last name,Name,Email");
    expect(csvOut).toContain("asha@waivenexa.ai");
    expect(csvOut).not.toContain("arjun.reddy@waivenexa.ai");
  });

  it.each(["admin", "manager", "employee"] as const)("blocks %s from adding people", async (who) => {
    signInAs(who);
    for (const path of ["/users", "/users/invite", "/users/import"]) {
      expect((await failure(call("POST", ORG + path, { role: "MEMBER" }))).status).toBe(403);
    }
  });

  it("denies employees management actions", async () => {
    signInAs("employee");
    expect((await call<Paginated<Member>>("GET", `${ORG}/users`)).total).toBeGreaterThan(0);
    expect((await failure(call("POST", `${ORG}/users/invite`, { email: "a@b.co", role: "MEMBER" }))).status).toBe(403);
    expect((await failure(call("GET", `${ORG}/users/export`))).status).toBe(403);
  });
});

describe("mock departments", () => {
  beforeEach(() => signInAs("admin"));

  it("lists with counts and shows members", async () => {
    const page = await call<Paginated<Department>>("GET", `${ORG}/departments`);
    expect(page.items.map((d) => d.name)).toEqual(["Customer Success", "Engineering", "Executive", "IT & Operations", "Marketing", "Sales"]);
    const eng = page.items.find((d) => d.id === "dep_eng")!;
    expect(eng.head?.id).toBe("usr_vikram");
    expect(eng.memberCount).toBeGreaterThan(5);
    expect(eng.teamCount).toBe(2);
    expect((await call<Paginated<Department>>("GET", `${ORG}/departments?search=brand`)).items.map((d) => d.id)).toEqual(["dep_mkt"]);
    const detail = await call<DepartmentDetail>("GET", `${ORG}/departments/dep_cs`);
    expect(detail.members.map((m) => m.id)).toContain("usr_ananya");
  });

  it("creates, updates, sets members and deletes", async () => {
    const d = await call<Department>("POST", `${ORG}/departments`, { name: "Legal", description: "Contracts", headUserId: "usr_emma", memberIds: ["usr_rahul"] });
    expect(d).toMatchObject({ name: "Legal", memberCount: 2, head: { id: "usr_emma" } });
    expect((await failure(call("POST", `${ORG}/departments`, { name: "legal" }))).code).toBe("DEPARTMENT_EXISTS");
    expect((await failure(call("POST", `${ORG}/departments`, { name: "X1", headUserId: "usr_olivia" }))).code).toBe("MEMBER_NOT_FOUND");
    expect((await call<Department>("PATCH", `${ORG}/departments/${d.id}`, { name: "Legal & Compliance" })).name).toBe("Legal & Compliance");
    const members = await call<DepartmentDetail>("PUT", `${ORG}/departments/${d.id}/members`, { userIds: ["usr_zara"] });
    expect(members.members.map((m) => m.id).sort()).toEqual(["usr_emma", "usr_zara"]);
    expect((await lastAudit("Departments"))?.action).toBe("UPDATE");
    await call("DELETE", `${ORG}/departments/${d.id}`);
    expect((await call<MemberDetail>("GET", `${ORG}/users/usr_zara`)).department).toBeNull();
  });

  it("forbids employees from creating departments", async () => {
    signInAs("employee");
    expect((await failure(call("POST", `${ORG}/departments`, { name: "Nope" }))).status).toBe(403);
  });
});

describe("mock teams", () => {
  beforeEach(() => signInAs("manager"));

  it("lists with filters and shows members", async () => {
    const page = await call<Paginated<Team>>("GET", `${ORG}/teams?pageSize=100`);
    expect(page.total).toBe(11);
    expect((await call<Paginated<Team>>("GET", `${ORG}/teams?departmentId=none`)).items.map((t) => t.id)).toEqual(["team_culture"]);
    expect((await call<Paginated<Team>>("GET", `${ORG}/teams?departmentId=dep_sales`)).total).toBe(3);
    expect((await call<Paginated<Team>>("GET", `${ORG}/teams?userId=usr_ananya`)).total).toBe(2);
    const detail = await call<TeamDetail>("GET", `${ORG}/teams/team_platform`);
    expect(detail.manager?.id).toBe("usr_vikram");
    expect(detail.members.find((m) => m.isManager)?.id).toBe("usr_vikram");
  });

  it("creates, edits and manages members", async () => {
    const t = await call<Team>("POST", `${ORG}/teams`, { name: "Voice QA", departmentId: "dep_eng", managerUserId: "usr_sneha", memberIds: ["usr_harsh"] });
    expect(t.memberCount).toBe(2);
    expect((await failure(call("POST", `${ORG}/teams`, { name: "voice qa" }))).code).toBe("TEAM_EXISTS");
    const added = await call<TeamDetail>("POST", `${ORG}/teams/${t.id}/members`, { userIds: ["usr_kavya"] });
    expect(added.memberCount).toBe(3);
    expect((await failure(call("DELETE", `${ORG}/teams/${t.id}/members/usr_sneha`))).code).toBe("TEAM_MANAGER_REQUIRED");
    expect((await call<TeamDetail>("DELETE", `${ORG}/teams/${t.id}/members/usr_kavya`)).memberCount).toBe(2);
    const set = await call<TeamDetail>("PUT", `${ORG}/teams/${t.id}/members`, { userIds: [] });
    expect(set.members.map((m) => m.id)).toEqual(["usr_sneha"]);
    expect((await call<Team>("PATCH", `${ORG}/teams/${t.id}`, { managerUserId: "usr_harsh" })).manager?.id).toBe("usr_harsh");
    // Managers can't delete teams.
    expect((await failure(call("DELETE", `${ORG}/teams/${t.id}`))).status).toBe(403);
    signInAs("admin");
    await call("DELETE", `${ORG}/teams/team_growth`);
    expect((await failure(call("GET", `${ORG}/teams/team_growth`))).code).toBe("TEAM_NOT_FOUND");
  });
});

describe("mock roles", () => {
  beforeEach(() => signInAs("admin"));

  it("lists system and custom roles with members", async () => {
    const roles = await call<RolesResponse>("GET", `${ORG}/roles`);
    expect(roles.system.map((r) => r.key)).toEqual(["OWNER", "MEMBER"]);
    expect(roles.system[0]?.memberCount).toBe(1);
    expect(roles.custom.map((r) => r.name)).toContain("Sales Ops");
    expect(roles.custom.find((r) => r.id === "role_finance")?.permissions).toContain("reports:approve");
    expect((await call<SystemRoleInfo>("GET", `${ORG}/roles/system/member`)).name).toBe("Employee");
    const sys = await call<Paginated<RoleMember>>("GET", `${ORG}/roles/system/MEMBER/members`);
    expect(sys.items.map((m) => m.id)).toEqual(expect.arrayContaining(["usr_rohan"]));
    const custom = await call<Paginated<RoleMember>>("GET", `${ORG}/roles/role_sales_ops/members?search=grace`);
    expect(custom.items.map((m) => m.id)).toEqual(["usr_grace"]);
    expect((await call<CustomRole>("GET", `${ORG}/roles/role_finance`)).memberCount).toBe(1);
  });

  it("creates, updates, duplicates, assigns and deletes custom roles", async () => {
    const role = await call<CustomRole>("POST", `${ORG}/roles`, { name: "Recruiter", color: "#db2777", permissions: ["member:export", "member:read"] });
    expect(role).toMatchObject({ key: "recruiter", color: "#DB2777", memberCount: 0 });
    expect((await failure(call("POST", `${ORG}/roles`, { name: "recruiter", color: "#000000", permissions: [] }))).code).toBe("ROLE_EXISTS");
    expect((await failure(call("POST", `${ORG}/roles`, { name: "Billing boss", color: "#000000", permissions: ["billing:manage"] }))).code).toBe("PERMISSION_ESCALATION");
    expect((await failure(call("POST", `${ORG}/roles`, { name: "Ghost", color: "#000000", permissions: ["ghost:haunt"] }))).code).toBe("UNKNOWN_PERMISSION");

    const updated = await call<CustomRole>("PATCH", `${ORG}/roles/${role.id}`, { permissions: ["member:export", "member:read", "reports:approve"] });
    expect(updated.permissions).toContain("reports:approve");
    const copy = await call<CustomRole>("POST", `${ORG}/roles/${role.id}/duplicate`, {});
    expect(copy.name).toBe("Recruiter (copy)");

    const assigned = await call<{ assigned: number; skipped: number }>("POST", `${ORG}/roles/${role.id}/members`, { userIds: ["usr_emma", "usr_tanvi"] });
    expect(assigned).toMatchObject({ assigned: 2, skipped: 0 });
    expect((await call<{ assigned: number; skipped: number }>("POST", `${ORG}/roles/${role.id}/members`, { userIds: ["usr_emma"] })).skipped).toBe(1);
    expect((await call<MemberDetail>("GET", `${ORG}/users/usr_emma`)).effectivePermissions).toContain("reports:approve");
    expect((await failure(call("POST", `${ORG}/roles/${role.id}/members`, { userIds: ["usr_aarav"] }))).code).toBe("ROLE_HIERARCHY");
    await call("DELETE", `${ORG}/roles/${role.id}/members/usr_tanvi`);
    expect((await failure(call("DELETE", `${ORG}/roles/${role.id}/members/usr_tanvi`))).code).toBe("ROLE_ASSIGNMENT_NOT_FOUND");

    await call("DELETE", `${ORG}/roles/${role.id}`);
    expect((await call<MemberDetail>("GET", `${ORG}/users/usr_emma`)).customRoles).toEqual([]);
  });

  it("forbids employees from creating roles", async () => {
    signInAs("employee");
    expect((await call<RolesResponse>("GET", `${ORG}/roles`)).system).toHaveLength(2);
    expect((await failure(call("POST", `${ORG}/roles`, { name: "Mine", color: "#000000", permissions: [] }))).status).toBe(403);
  });
});

describe("mock permissions", () => {
  beforeEach(() => signInAs("admin"));

  it("serves the catalog, custom permissions and matrix", async () => {
    const catalog = await call<PermissionCatalog>("GET", `${ORG}/permissions`);
    expect(catalog.customCount).toBe(5);
    expect(catalog.total).toBe(catalog.systemCount + 5);
    expect(catalog.groups.find((g) => g.module === "AI")?.permissions.map((p) => p.key)).toContain("voice:listen-recordings");
    expect(catalog.groups.at(-1)?.module).toBe("Reports");

    const custom = await call<{ items: CustomPermission[] }>("GET", `${ORG}/permissions/custom`);
    expect(custom.items.find((p) => p.key === "reports:schedule")?.roleCount).toBe(2);

    const m = await call<PermissionMatrix>("GET", `${ORG}/permissions/matrix`);
    expect(m.roles.slice(0, 2).map((r) => r.id)).toEqual(["OWNER", "MEMBER"]);
    expect(m.roles[0]?.permissions.length).toBe(catalog.systemCount);
  });

  it("edits the matrix for base and custom roles; the owner row stays full", async () => {
    const m = await call<PermissionMatrix>("PUT", `${ORG}/permissions/matrix`, {
      changes: [
        { roleId: "MEMBER", permission: "team:delete", granted: true },
        { roleId: "role_finance", permission: "billing:read", granted: false },
      ],
    });
    expect(m.roles.find((r) => r.id === "MEMBER")?.permissions).toContain("team:delete");
    expect(m.roles.find((r) => r.id === "role_finance")?.permissions).not.toContain("billing:read");
    expect((await call<MemberDetail>("GET", `${ORG}/users/usr_rohan`)).effectivePermissions).toContain("team:delete");
    expect((await failure(call("PUT", `${ORG}/permissions/matrix`, { changes: [{ roleId: "OWNER", permission: "org:read", granted: false }] }))).code).toBe("ROLE_NOT_EDITABLE");
    expect((await failure(call("PUT", `${ORG}/permissions/matrix`, { changes: [{ roleId: "MEMBER", permission: "billing:manage", granted: true }] }))).code).toBe("PERMISSION_ESCALATION");
  });

  it("manages custom permissions", async () => {
    const p = await call<CustomPermission>("POST", `${ORG}/permissions/custom`, { key: "invoices:approve", name: "Approve invoices", module: "Finance" });
    expect(p.roleCount).toBe(0);
    expect((await failure(call("POST", `${ORG}/permissions/custom`, { key: "member:read", name: "Dup", module: "Users" }))).code).toBe("PERMISSION_RESERVED");
    expect((await failure(call("POST", `${ORG}/permissions/custom`, { key: "invoices:approve", name: "Dup", module: "Finance" }))).code).toBe("PERMISSION_EXISTS");
    expect((await call<CustomPermission>("PATCH", `${ORG}/permissions/custom/${p.id}`, { name: "Approve vendor invoices", module: "Finance" })).name).toBe("Approve vendor invoices");
    await call("DELETE", `${ORG}/permissions/custom/perm_reports_approve`);
    expect((await call<CustomRole>("GET", `${ORG}/roles/role_finance`)).permissions).not.toContain("reports:approve");
  });

  it("shows effective permissions and edits overrides", async () => {
    const rahul = await call<EffectivePermissions>("GET", `${ORG}/permissions/users/usr_rahul`);
    expect(rahul.overrides).toEqual([expect.objectContaining({ permission: "member:read", effect: "DENY" })]);
    expect(rahul.permissions.find((p) => p.key === "member:read")).toMatchObject({ granted: false, sources: ["BASE_ROLE", "DENY"] });
    expect(rahul.customRoles[0]?.name).toBe("Finance");

    const allowed = await call<EffectivePermissions>("PUT", `${ORG}/permissions/users/usr_rahul/overrides`, { permission: "team:update", effect: "ALLOW" });
    expect(allowed.permissions.find((p) => p.key === "team:update")?.granted).toBe(true);
    const removed = await call<EffectivePermissions>("DELETE", `${ORG}/permissions/users/usr_rahul/overrides?permission=member:read`);
    expect(removed.permissions.find((p) => p.key === "member:read")?.granted).toBe(true);
    expect((await failure(call("DELETE", `${ORG}/permissions/users/usr_rahul/overrides?permission=member:read`))).code).toBe("OVERRIDE_NOT_FOUND");
    expect((await failure(call("PUT", `${ORG}/permissions/users/usr_aarav/overrides`, { permission: "org:read", effect: "DENY" }))).code).toBe("OWNER_NOT_RESTRICTABLE");
    expect((await lastAudit("Permissions"))?.action).toBe("DELETE");
  });

  it("denies employees override changes", async () => {
    signInAs("employee");
    expect((await failure(call("PUT", `${ORG}/permissions/users/usr_divya/overrides`, { permission: "org:read", effect: "DENY" }))).status).toBe(403);
  });
});

describe("mock people modules in a new organization", () => {
  it("works with no seed rows", async () => {
    signInAs("employee");
    const org = await call<{ id: string }>("POST", "/organizations", { name: "Acme Robotics" });
    const base = `/organizations/${org.id}`;
    expect((await call<Paginated<Member>>("GET", `${base}/users`)).total).toBe(1);
    expect((await call<Paginated<Department>>("GET", `${base}/departments`)).total).toBe(0);
    expect((await call<Paginated<Team>>("GET", `${base}/teams`)).total).toBe(0);
    expect((await call<RolesResponse>("GET", `${base}/roles`)).custom).toEqual([]);
    expect((await call<PermissionCatalog>("GET", `${base}/permissions`)).customCount).toBe(0);
    const d = await call<Department>("POST", `${base}/departments`, { name: "Robotics" });
    expect(d.memberCount).toBe(0);
  });
});
