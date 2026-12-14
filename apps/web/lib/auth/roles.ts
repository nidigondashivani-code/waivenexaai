/**
 * Application roles used by sign-in and the profile menu, and how they map onto the organization
 * roles the permission system understands (OWNER > ADMIN > MANAGER > MEMBER > VIEWER).
 */
import type { SystemRole } from "@/foundation/shared/types";

export type AppRole = "SUPER_ADMIN" | "ORG_ADMIN" | "MANAGER" | "EMPLOYEE" | "VIEWER";

export const APP_ROLE_LABELS: Record<AppRole, string> = {
  SUPER_ADMIN: "Super Admin",
  ORG_ADMIN: "Organization Admin",
  MANAGER: "Manager",
  EMPLOYEE: "Employee",
  VIEWER: "Viewer",
};

/** The organization role each application role signs in with. */
export const APP_ROLE_TO_ORG_ROLE: Record<AppRole, SystemRole> = {
  SUPER_ADMIN: "OWNER",
  ORG_ADMIN: "ADMIN",
  MANAGER: "MANAGER",
  EMPLOYEE: "MEMBER",
  VIEWER: "VIEWER",
};

/** For accounts without an explicit application role. */
export const ORG_ROLE_TO_APP_ROLE: Record<SystemRole, AppRole> = {
  OWNER: "ORG_ADMIN",
  ADMIN: "ORG_ADMIN",
  MANAGER: "MANAGER",
  MEMBER: "EMPLOYEE",
  VIEWER: "VIEWER",
};

/** The application role of a signed-in person in one organization. SUPER_ADMIN is account-wide; the rest follow the membership. */
export const resolveAppRole = (user: { appRole?: AppRole | null } | null | undefined, orgRole: SystemRole): AppRole =>
  user?.appRole === "SUPER_ADMIN" ? "SUPER_ADMIN" : ORG_ROLE_TO_APP_ROLE[orgRole];
