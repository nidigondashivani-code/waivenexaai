import * as React from "react";
import { usePathname, useRouter } from "@/shared/controllers/router";
import { allNavItems } from "@/config/navigation";
import { matchesPrefix, routes } from "@/config/routes";
import type { Membership } from "@/services/api/types";

const STORAGE_KEY = "wn_active_org";

interface OrganizationContextValue {
  /** The organization (tenant) the dashboard is currently showing. */
  active: Membership;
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

  const router = useRouter();
  const pathname = usePathname();
  const switchTo = React.useCallback((organizationId: string) => {
    localStorage.setItem(STORAGE_KEY, organizationId);
    setActiveId(organizationId);
    // A record page (an agent, a conversation…) belongs to the old organization: go to its list instead.
    const list = sectionOf(pathname);
    if (list && list !== pathname) router.replace(list);
  }, [pathname, router]);

  const value = React.useMemo(() => ({ active, memberships, switchTo }), [active, memberships, switchTo]);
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
