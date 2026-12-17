import { ROLE_LABELS, type SystemRole } from "@/shared/models/types";

/** Higher = more privileged (mirrors the API's ROLE_RANK). */
export const ROLE_RANK: Record<SystemRole, number> = { OWNER: 50, ADMIN: 40, MANAGER: 30, MEMBER: 20, VIEWER: 10 };

export const ROLE_DESCRIPTIONS: Record<SystemRole, string> = {
  OWNER: "Full control, including billing and deleting the organization.",
  ADMIN: "Manages people, security, integrations and developer settings.",
  MANAGER: "Runs departments and teams, invites people and sees activity.",
  MEMBER: "Uses the platform and AI modules day to day.",
  VIEWER: "Read-only access to organization data.",
};

export const ROLE_ORDER: SystemRole[] = ["OWNER", "ADMIN", "MANAGER", "MEMBER", "VIEWER"];

/** Roles the caller may grant: never above their own. */
export function grantableRoles(myRole: string): SystemRole[] {
  const mine = ROLE_RANK[myRole as SystemRole] ?? 0;
  return ROLE_ORDER.filter((r) => ROLE_RANK[r] <= mine);
}

export const canManageRole = (myRole: string, target: SystemRole) => (ROLE_RANK[myRole as SystemRole] ?? 0) >= ROLE_RANK[target];

export const roleOptions = (roles: SystemRole[]) =>
  roles.map((r) => ({ value: r, label: ROLE_LABELS[r], description: ROLE_DESCRIPTIONS[r] }));

export const ROLE_BADGE: Record<SystemRole, "default" | "info" | "success" | "secondary" | "soft"> = {
  OWNER: "default",
  ADMIN: "info",
  MANAGER: "success",
  MEMBER: "soft",
  VIEWER: "secondary",
};
