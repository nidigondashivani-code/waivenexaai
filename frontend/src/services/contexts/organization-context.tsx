import { useQueryClient } from "@tanstack/react-query";
import { orgApi } from "@/shared/services/api";
import * as React from "react";
import { usePathname, useRouter } from "@/shared/controllers/router";
import { allNavItems } from "@/config/navigation";
import { matchesPrefix, routes } from "@/config/routes";
import type { Membership } from "@/services/api/types";

const STORAGE_KEY = "wn_active_org";

interface OrganizationContextValue {
  /** The organization (tenant) the dashboard is currently showing. */
  active: Membership;
  permissions: ReadonlySet<string>;
  api: ReturnType<typeof orgApi>;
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
  const [activeId, setActiveId] = React.useState<string | null>(() => (typeof window === "undefined" ? null : localStorage.getItem(STORAGE_KEY)));

  const active = memberships.find((m) => m.organization.id === activeId) ?? memberships[0]!;

  const client = useQueryClient();
  const id = active.organization.id;
  const previous = React.useRef(id);
  React.useEffect(() => {
    if (previous.current !== id) client.removeQueries({ queryKey: [previous.current] });
    previous.current = id;
  }, [client, id]);
  const api = React.useMemo(() => orgApi(id), [id]);
  const permissions = React.useMemo(() => {
    const allowed = new Set(active.permissions);
    if (active.role !== "OWNER") {
      allowed.delete("member:invite");
      allowed.delete("member:import");
    }
    return allowed;
  }, [active.permissions, active.role]);
  const router = useRouter();
  const pathname = usePathname();
  const switchTo = React.useCallback((organizationId: string) => {
    if (organizationId === id || !memberships.some((m) => m.organization.id === organizationId)) return;
    localStorage.setItem(STORAGE_KEY, organizationId);
    setActiveId(organizationId);
    // A record page (an agent, a conversation…) belongs to the old organization: go to its list instead.
    const list = sectionOf(pathname);
    if (list && list !== pathname) router.replace(list);
  }, [id, memberships, pathname, router]);

  const value = React.useMemo(() => ({ active, memberships, switchTo, api, permissions }), [active, memberships, switchTo, api, permissions]);
  return <OrganizationContext.Provider value={value}>{children}</OrganizationContext.Provider>;
}

/** The menu page a path belongs to (the longest matching menu link). */
function sectionOf(pathname: string): string | undefined {
  let best: string | undefined;
  for (const item of allNavItems()) {
    // The dashboard home matches every path; only a real section counts.
    if (item.href === routes.dashboard) continue;
    if (matchesPrefix(pathname, item.href) && (!best || item.href.length > best.length)) best = item.href;
  }
  return best;
}

export function useActiveOrganization() {
  const ctx = React.useContext(OrganizationContext);
  if (!ctx) throw new Error("useActiveOrganization must be used within <OrganizationProvider>");
  return ctx;
}
