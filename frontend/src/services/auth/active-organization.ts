/** Which of a person's organizations the dashboard is scoped to, remembered per browser. */
import type { Membership } from "@/services/api/types";

const STORAGE_KEY = "wn_active_org";

export const readActiveOrganizationId = () => (typeof window === "undefined" ? null : localStorage.getItem(STORAGE_KEY));
export const saveActiveOrganizationId = (organizationId: string) => localStorage.setItem(STORAGE_KEY, organizationId);

/** The remembered organization, or the first membership if that one is gone. */
export const pickActiveMembership = (memberships: Membership[], activeId: string | null): Membership | undefined =>
  memberships.find((m) => m.organization.id === activeId) ?? memberships[0];
