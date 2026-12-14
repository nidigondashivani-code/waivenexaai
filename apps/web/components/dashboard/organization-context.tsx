"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { orgApi, type OrgApi } from "@/foundation/shared/services/api";
import type { Membership } from "@/lib/api/types";
import { pickActiveMembership, readActiveOrganizationId, saveActiveOrganizationId } from "@/lib/auth/active-organization";

interface OrganizationContextValue {
  /** The organization (tenant) the dashboard is currently showing. */
  active: Membership;
  /** Effective permissions in the active organization. */
  permissions: ReadonlySet<string>;
  /** API client scoped to the active organization. */
  api: OrgApi;
  memberships: Membership[];
  switchTo: (organizationId: string) => void;
}

const OrganizationContext = React.createContext<OrganizationContextValue | null>(null);

/**
 * Tracks which of the user's organizations the dashboard is scoped to. Remembered per browser;
 * falls back to the first membership if the saved one is gone. API calls for tenant data send
 * `active.organization.id` as the `x-organization-id` header.
 */
export function OrganizationProvider({ memberships, children }: { memberships: Membership[]; children: React.ReactNode }) {
  const [activeId, setActiveId] = React.useState<string | null>(readActiveOrganizationId);

  const active = pickActiveMembership(memberships, activeId)!;

  const organizationId = active.organization.id;
  const api = React.useMemo(() => orgApi(organizationId), [organizationId]);
  const permissions = React.useMemo(() => new Set(active.permissions), [active.permissions]);

  // Switching drops the previous organization's data from memory, once the screens have moved to the new one.
  // (Signing out clears everything: see AuthProvider.)
  const queryClient = useQueryClient();
  const loadedOrganizationId = React.useRef(organizationId);
  React.useEffect(() => {
    if (loadedOrganizationId.current === organizationId) return;
    queryClient.removeQueries({ queryKey: [loadedOrganizationId.current] });
    loadedOrganizationId.current = organizationId;
  }, [queryClient, organizationId]);

  const switchTo = React.useCallback((organizationId: string) => {
    saveActiveOrganizationId(organizationId);
    setActiveId(organizationId);
  }, []);

  const value = React.useMemo(() => ({ active, permissions, api, memberships, switchTo }), [active, permissions, api, memberships, switchTo]);
  return <OrganizationContext.Provider value={value}>{children}</OrganizationContext.Provider>;
}

export function useActiveOrganization() {
  const ctx = React.useContext(OrganizationContext);
  if (!ctx) throw new Error("useActiveOrganization must be used within <OrganizationProvider>");
  return ctx;
}
