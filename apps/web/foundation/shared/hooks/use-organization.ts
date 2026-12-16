"use client";

import { useActiveOrganization } from "@/components/dashboard/organization-context";

/** The active organization id, its API client and the caller's effective permissions. */
export function useOrg() {
  const { active, permissions, api } = useActiveOrganization();
  return { organizationId: active.organization.id, organization: active.organization, role: active.role, permissions, api };
}

/**
 * `useCan("member:invite")` → boolean. Pass several to require all of them.
 * UI hint only: the API enforces the same permissions.
 */
export function useCan(...required: string[]): boolean {
  const { permissions } = useOrg();
  return required.every((p) => permissions.has(p));
}
