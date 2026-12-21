/**
 * Seed data for the core tables: one organization ("GAVOX AI Technologies"), the four demo
 * sign-in accounts and ~20 colleagues across departments and teams. Dates are relative to the
 * moment the database is seeded, so the data always looks recent.
 */
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "@/services/auth/demo-accounts";

import type { SystemRole } from "@/shared/models/types";
import { daysAgo, daysFromNow, minutesAgo, prng } from "../http";
import type { AccountRow, CoreTables, CustomRoleRow, DepartmentRow, MembershipRow, MembershipStatus, OrganizationRow, TeamMemberRow, TeamRow } from "./tables";

export const DEMO_ORG_ID = "org_waivenexa";

/** Stable ids so module seeds can reference people directly. */
export const SEED_USERS = {
  superAdmin: "usr_aarav",
  admin: "usr_priya",
  employeeLead: "usr_ishaan",
  employee: "usr_ananya",
} as const;

const DEMO_IDS = [SEED_USERS.superAdmin, SEED_USERS.admin, SEED_USERS.employee];

const DEPARTMENTS: { id: string; name: string; description: string; head: string }[] = [
  { id: "dep_exec", name: "Executive", description: "Leadership, strategy and company operations.", head: SEED_USERS.superAdmin },
  { id: "dep_eng", name: "Engineering", description: "Platform, AI and infrastructure engineering.", head: "usr_vikram" },
  { id: "dep_sales", name: "Sales", description: "New business and enterprise accounts.", head: SEED_USERS.employeeLead },
  { id: "dep_cs", name: "Customer Success", description: "Onboarding, support and renewals.", head: "usr_meera" },
  { id: "dep_mkt", name: "Marketing", description: "Brand, demand generation and content.", head: "usr_sofia" },
  { id: "dep_ops", name: "IT & Operations", description: "Internal tools, security, finance and people ops.", head: SEED_USERS.admin },
];

interface Person {
  id: string;
  first: string;
  last: string;
  title: string;
  dept: string;
  role: SystemRole;
  status?: MembershipStatus;
  email?: string;
  mfa?: boolean;
  phone?: string;
}

const PEOPLE: Person[] = [
  { id: "usr_vikram", first: "Vikram", last: "Nair", title: "VP of Engineering", dept: "dep_eng", role: "ADMIN", mfa: true },
  { id: "usr_meera", first: "Meera", last: "Krishnan", title: "Head of Customer Success", dept: "dep_cs", role: "MEMBER", mfa: true },
  { id: "usr_sofia", first: "Sofia", last: "Fernandes", title: "Marketing Director", dept: "dep_mkt", role: "MEMBER" },
  { id: "usr_arjun", first: "Arjun", last: "Reddy", title: "Senior Backend Engineer", dept: "dep_eng", role: "MEMBER", mfa: true },
  { id: "usr_kavya", first: "Kavya", last: "Pillai", title: "Frontend Engineer", dept: "dep_eng", role: "MEMBER" },
  { id: "usr_daniel", first: "Daniel", last: "Brooks", title: "ML Engineer", dept: "dep_eng", role: "MEMBER", mfa: true },
  { id: "usr_neha", first: "Neha", last: "Gupta", title: "DevOps Engineer", dept: "dep_eng", role: "MEMBER" },
  { id: "usr_ishaan", first: "Ishaan", last: "Kapoor", title: "Account Executive", dept: "dep_sales", role: "MEMBER" },
  { id: "usr_zara", first: "Zara", last: "Khan", title: "Sales Development Rep", dept: "dep_sales", role: "MEMBER" },
  { id: "usr_liam", first: "Liam", last: "O'Connor", title: "Enterprise Account Executive", dept: "dep_sales", role: "MEMBER" },
  { id: "usr_divya", first: "Divya", last: "Menon", title: "Support Specialist", dept: "dep_cs", role: "MEMBER" },
  { id: "usr_karan", first: "Karan", last: "Malhotra", title: "Implementation Manager", dept: "dep_cs", role: "MEMBER" },
  { id: "usr_aisha", first: "Aisha", last: "Rahman", title: "Content Strategist", dept: "dep_mkt", role: "MEMBER" },
  { id: "usr_tanvi", first: "Tanvi", last: "Joshi", title: "Product Designer", dept: "dep_eng", role: "MEMBER" },
  { id: "usr_rahul", first: "Rahul", last: "Bose", title: "Finance Analyst", dept: "dep_ops", role: "MEMBER" },
  { id: "usr_emma", first: "Emma", last: "Wilson", title: "People Operations", dept: "dep_ops", role: "MEMBER" },
  { id: "usr_siddharth", first: "Siddharth", last: "Rao", title: "Security Engineer", dept: "dep_ops", role: "ADMIN", mfa: true },
  { id: "usr_nikhil", first: "Nikhil", last: "Desai", title: "Solutions Consultant", dept: "dep_sales", role: "MEMBER", status: "DEACTIVATED" },
  { id: "usr_olivia", first: "Olivia", last: "Chen", title: "Growth Marketer", dept: "dep_mkt", role: "MEMBER", status: "INVITED" },
  { id: "usr_farhan", first: "Farhan", last: "Ali", title: "Data Analyst", dept: "dep_ops", role: "MEMBER", status: "INVITED" },
];

const TEAMS: { id: string; name: string; description: string; dept: string; manager: string; members: string[] }[] = [
  { id: "team_platform", name: "Platform", description: "Core APIs, auth and multi-tenancy.", dept: "dep_eng", manager: "usr_vikram", members: ["usr_arjun", "usr_neha", "usr_kavya"] },
  { id: "team_ai", name: "AI & Voice", description: "LLM orchestration, voice agents and RAG.", dept: "dep_eng", manager: "usr_daniel", members: ["usr_daniel", "usr_arjun", "usr_tanvi"] },
  { id: "team_enterprise", name: "Enterprise Sales", description: "Strategic and enterprise accounts.", dept: "dep_sales", manager: SEED_USERS.employeeLead, members: ["usr_liam", "usr_ishaan", "usr_nikhil"] },
  { id: "team_sdr", name: "Inbound SDRs", description: "Qualify inbound leads and book demos.", dept: "dep_sales", manager: SEED_USERS.employeeLead, members: ["usr_zara", "usr_ishaan"] },
  { id: "team_support", name: "Support", description: "Tier 1 and tier 2 customer support.", dept: "dep_cs", manager: "usr_meera", members: [SEED_USERS.employee, "usr_divya"] },
  { id: "team_onboarding", name: "Onboarding", description: "Implementation and customer onboarding.", dept: "dep_cs", manager: "usr_karan", members: ["usr_karan", SEED_USERS.employee] },
  { id: "team_growth", name: "Growth", description: "Campaigns, content and lifecycle marketing.", dept: "dep_mkt", manager: "usr_sofia", members: ["usr_aisha", "usr_olivia"] },
  { id: "team_secops", name: "Security & IT", description: "Identity, devices and compliance.", dept: "dep_ops", manager: SEED_USERS.admin, members: ["usr_siddharth", "usr_emma"] },
];

const CUSTOM_ROLES: Omit<CustomRoleRow, "organizationId" | "createdAt" | "updatedAt">[] = [
  {
    id: "role_support_lead",
    key: "support-lead",
    name: "Support Lead",
    description: "Leads the support desk: sees activity and manages files.",
    color: "#0ea5e9",
    permissions: ["activity:read", "storage:create", "storage:delete", "notification:manage"],
  },
  {
    id: "role_finance",
    key: "finance",
    name: "Finance",
    description: "Reads billing and exports reports.",
    color: "#10b981",
    permissions: ["billing:read", "activity:export", "audit:read", "member:export"],
  },
  {
    id: "role_integrator",
    key: "integrations-engineer",
    name: "Integrations Engineer",
    description: "Builds against the API: keys, webhooks and developer tools.",
    color: "#8b5cf6",
    permissions: ["apikey:read", "apikey:create", "webhook:read", "webhook:create", "webhook:update", "developer:access", "integration:read"],
  },
];

const CUSTOM_ROLE_ASSIGNMENTS: Record<string, string[]> = {
  [SEED_USERS.employee]: [],
  usr_meera: ["role_support_lead"],
  usr_divya: ["role_support_lead"],
  usr_rahul: ["role_finance"],
  usr_arjun: ["role_integrator"],
  usr_neha: ["role_integrator"],
};

function splitName(name: string) {
  const [first, ...rest] = name.split(" ");
  return { first: first ?? name, last: rest.join(" ") || null };
}

export function seedCore(): CoreTables {
  const rand = prng(42);
  const createdAt = daysAgo(420);

  const organization: OrganizationRow = {
    id: DEMO_ORG_ID,
    name: "GAVOX AI Technologies",
    slug: "waivenexa",
    size: "SIZE_51_200",
    industry: "Software & SaaS",
    logoUrl: null,
    primaryColor: "#2563eb",
    planKey: "business",
    createdAt,
    updatedAt: daysAgo(3),
  };

  const accounts: AccountRow[] = [];
  const memberships: MembershipRow[] = [];

  DEMO_ACCOUNTS.forEach((demo, i) => {
    const id = DEMO_IDS[i]!;
    const { first, last } = splitName(demo.name);
    const joined = daysAgo(400 - i * 30);
    accounts.push({
      id,
      email: demo.email,
      name: demo.name,
      firstName: first,
      lastName: last,
      avatarUrl: null,
      phone: `+91 98${String(45000000 + i * 1234567).slice(0, 8)}`,
      password: DEMO_PASSWORD,
      emailVerified: true,
      mfaEnabled: false,
      appRole: demo.role === "SUPER_ADMIN" ? "SUPER_ADMIN" : null,
      lastLoginAt: i === 0 ? minutesAgo(35) : daysAgo(i, 3),
      createdAt: joined,
      updatedAt: daysAgo(5),
    });
    memberships.push({
      id: `mem_${id.slice(4)}`,
      organizationId: DEMO_ORG_ID,
      userId: id,
      role: demo.role === "SUPER_ADMIN" ? "OWNER" : demo.role,
      status: "ACTIVE",
      jobTitle: demo.jobTitle,
      departmentId: ["dep_exec", "dep_ops", "dep_sales", "dep_cs"][i]!,
      customRoleIds: CUSTOM_ROLE_ASSIGNMENTS[id] ?? [],
      allow: [],
      deny: [],
      invitedById: i === 0 ? null : SEED_USERS.superAdmin,
      invitationExpiresAt: null,
      joinedAt: joined,
      deactivatedAt: null,
      createdAt: joined,
      updatedAt: daysAgo(5),
    });
  });

  PEOPLE.forEach((p, i) => {
    const status = p.status ?? "ACTIVE";
    const joined = daysAgo(360 - i * 15);
    const email = p.email ?? `${p.first}.${p.last.replace(/[^a-z]/gi, "")}`.toLowerCase() + "@waivenexa.ai";
    accounts.push({
      id: p.id,
      email,
      name: `${p.first} ${p.last}`,
      firstName: p.first,
      lastName: p.last,
      avatarUrl: null,
      phone: rand.chance(0.6) ? `+91 9${rand.int(100000000, 999999999)}` : null,
      password: status === "INVITED" ? null : DEMO_PASSWORD,
      emailVerified: status !== "INVITED",
      mfaEnabled: !!p.mfa,
      appRole: null,
      lastLoginAt: status === "ACTIVE" ? daysAgo(rand.int(0, 12), rand.int(0, 20)) : status === "DEACTIVATED" ? daysAgo(48) : null,
      createdAt: joined,
      updatedAt: daysAgo(rand.int(1, 30)),
    });
    memberships.push({
      id: `mem_${p.id.slice(4)}`,
      organizationId: DEMO_ORG_ID,
      userId: p.id,
      role: p.role,
      status,
      jobTitle: p.title,
      departmentId: p.dept,
      customRoleIds: CUSTOM_ROLE_ASSIGNMENTS[p.id] ?? [],
      allow: p.id === "usr_kavya" ? ["webhook:read"] : [],
      deny: p.id === "usr_rahul" ? ["member:read"] : [],
      invitedById: rand.pick([SEED_USERS.superAdmin, SEED_USERS.admin, SEED_USERS.employeeLead]),
      invitationExpiresAt: status === "INVITED" ? daysFromNow(rand.int(2, 6)) : null,
      joinedAt: status === "INVITED" ? null : joined,
      deactivatedAt: status === "DEACTIVATED" ? daysAgo(45) : null,
      createdAt: status === "INVITED" ? daysAgo(rand.int(1, 4)) : joined,
      updatedAt: daysAgo(rand.int(1, 30)),
    });
  });

  const departments: DepartmentRow[] = DEPARTMENTS.map((d, i) => ({
    id: d.id,
    organizationId: DEMO_ORG_ID,
    name: d.name,
    description: d.description,
    headUserId: d.head,
    createdAt: daysAgo(410 - i * 5),
    updatedAt: daysAgo(20 - i),
  }));

  const teams: TeamRow[] = TEAMS.map((t, i) => ({
    id: t.id,
    organizationId: DEMO_ORG_ID,
    name: t.name,
    description: t.description,
    departmentId: t.dept,
    managerUserId: t.manager,
    createdAt: daysAgo(380 - i * 12),
    updatedAt: daysAgo(10 + i),
  }));

  const teamMembers: TeamMemberRow[] = TEAMS.flatMap((t, i) =>
    [...new Set([t.manager, ...t.members])].map((userId, j) => ({ teamId: t.id, userId, addedAt: daysAgo(370 - i * 12 - j) })),
  );

  const customRoles: CustomRoleRow[] = CUSTOM_ROLES.map((r, i) => ({
    ...r,
    organizationId: DEMO_ORG_ID,
    createdAt: daysAgo(200 - i * 20),
    updatedAt: daysAgo(30 - i * 5),
  }));

  return { organizations: [organization], accounts, memberships, departments, teams, teamMembers, customRoles, activity: [], audit: [] };
}
