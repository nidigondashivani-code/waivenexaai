/**
 * Where each role starts after signing in. Uses the profile the auth provider returned (`/auth/me`),
 * never anything the visitor typed. This only picks a page: the API checks every request itself.
 */
import { allNavItems } from "@/config/navigation";
import { matchesPrefix, routes, safeNext } from "@/config/routes";
import type { MeResponse, Membership } from "@/services/api/types";
import { pickActiveMembership } from "./active-organization";
import { resolveAppRole, type AppRole } from "./roles";

/** `/dashboard` is the organization overview; its widgets and sidebar are filtered by permission. */
export const ROLE_HOME: Record<AppRole, string> = {
  SUPER_ADMIN: routes.dashboard,
  ORG_ADMIN: routes.dashboard,
  MANAGER: routes.workspaces,
  EMPLOYEE: routes.dashboard,
  VIEWER: routes.dashboard,
};

/** The permission a dashboard page needs, from the same list that builds the sidebar. */
function canOpen(path: string, membership: Membership) {
  const pathname = path.split(/[?#]/, 1)[0] ?? "";
  const item = allNavItems().find((i) => !i.exact && matchesPrefix(pathname, i.href));
  return !item?.permission || membership.permissions.includes(item.permission);
}

export function landingPath(me: MeResponse & { user: { appRole?: AppRole | null } }, next: string | null | undefined, activeOrganizationId: string | null): string {
  const membership = pickActiveMembership(me.memberships, activeOrganizationId);
  // New accounts set up their organization first; the wizard ends on the dashboard.
  if (!membership) return routes.onboarding;

  const role = resolveAppRole(me.user, membership.role);
  const home = canOpen(ROLE_HOME[role], membership) ? ROLE_HOME[role] : routes.dashboard;
  // The page they were headed to wins, unless their role can't open it.
  const destination = safeNext(next, home);
  return canOpen(destination, membership) ? destination : home;
}
