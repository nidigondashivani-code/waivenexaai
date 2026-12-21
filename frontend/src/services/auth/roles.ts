import type { SystemRole } from "@/shared/models/types";

export type AppRole = "SUPER_ADMIN" | "OWNER" | "EMPLOYEE";

export const APP_ROLE_LABELS: Record<AppRole, string> = {
  SUPER_ADMIN: "Super Admin",
  OWNER: "Organization Owner",
  EMPLOYEE: "Employee",
};

// Platform status selects a dashboard. Organization permissions still come from membership.
export function resolveAppRole(user: { appRole?: AppRole | null } | null | undefined, role: SystemRole): AppRole | null {
  if (user?.appRole === "SUPER_ADMIN") return "SUPER_ADMIN";
  if (role === "MEMBER") return "EMPLOYEE";
  return role === "OWNER" ? role : null;
}
