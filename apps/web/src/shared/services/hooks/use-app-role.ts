import { usePathname } from "@/shared/controllers/router";
import { isOrganizationSection } from "@/config/navigation";
import { useAuth } from "@/controllers/providers/auth-provider";
import { resolveAppRole, type AppRole } from "@/services/auth/roles";
import { useOrg } from "./use-organization";

/** Which of the role-based dashboards is showing. Presentation only: access is decided by permissions (`useCan`). */
export function useAppRole(): AppRole {
  const { user } = useAuth();
  const { role } = useOrg();
  return resolveAppRole(user, role);
}

/** True on the manager's Organization pages, which use neutral text and icons instead of decorative colour. */
export function useNeutralTone(): boolean {
  const role = useAppRole();
  const pathname = usePathname();
  return role === "MANAGER" && isOrganizationSection(pathname);
}
