"use client";

import * as React from "react";
import { useActiveOrganization } from "@/components/dashboard/organization-context";
import { orgApi } from "../services/api";

/** The active organization id, its API client and the caller's effective permissions. */
export function useOrg() {
  const { active } = useActiveOrganization();
  const organizationId = active.organization.id;
  const api = React.useMemo(() => orgApi(organizationId), [organizationId]);
  const permissions = React.useMemo(() => new Set(active.permissions), [active.permissions]);
  return { organizationId, organization: active.organization, role: active.role, permissions, api };
}

/**
 * `useCan("member:invite")` → boolean. Pass several to require all of them.
 * UI hint only: the API enforces the same permissions.
 */
export function useCan(...required: string[]): boolean {
  const { permissions } = useOrg();
  return required.every((p) => permissions.has(p));
}
