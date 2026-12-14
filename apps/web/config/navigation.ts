/**
 * Dashboard navigation: the Foundation platform. Plain data (icon names, not components) so it can
 * be tested and reused by the sidebar, breadcrumbs, global search and the command palette.
 *
 * Business modules (AI Agents, Voice AI, CRM …) are not in the sidebar: they open from the Apps
 * launcher in the header and consume this foundation rather than duplicating it.
 */
import type { IconName } from "@/lib/icons";
import type { AppRole } from "@/lib/auth/roles";
import { matchesPrefix, routes } from "./routes";
import { modulePath, modules } from "./modules";

export interface NavItem {
  label: string;
  href: string;
  icon: IconName;
  description?: string;
  /** Match the exact path only (for the dashboard home). */
  exact?: boolean;
  /** Hidden unless the member has this permission. */
  permission?: string;
  /** Extra words for search ("people", "members" → Users). */
  keywords?: string[];
}

export interface NavSection {
  id: string;
  label: string;
  items: NavItem[];
}

export const dashboardNav: NavSection[] = [
  {
    id: "overview",
    label: "Overview",
    items: [{ label: "Dashboard", href: routes.dashboard, icon: "LayoutDashboard", exact: true, description: "Organization overview, usage and health" }],
  },
  {
    id: "organization",
    label: "Organization",
    items: [
      { label: "Organization", href: routes.organization, icon: "Building2", permission: "org:read", description: "Company profile, hours, localization, branding, offices", keywords: ["company", "branding", "logo", "locations", "business hours", "timezone", "currency", "languages"] },
      { label: "Workspace", href: routes.workspaces, icon: "Layers", permission: "workspace:read", description: "Workspaces, members, preferences and status", keywords: ["workspaces", "projects"] },
      { label: "Users", href: routes.users, icon: "Users", permission: "member:read", description: "Invite, manage and export people", keywords: ["people", "members", "invite", "employees"] },
      { label: "Departments", href: routes.departments, icon: "Network", permission: "department:read", description: "Departments, heads and members" },
      { label: "Teams", href: routes.teams, icon: "UsersRound", permission: "team:read", description: "Teams, managers and members" },
    ],
  },
  {
    id: "access",
    label: "Access control",
    items: [
      { label: "Roles", href: routes.roles, icon: "ShieldCheck", permission: "role:read", description: "System and custom roles" },
      { label: "Permissions", href: routes.permissions, icon: "Fingerprint", permission: "role:read", description: "Permission matrix and custom permissions", keywords: ["rbac", "matrix"] },
    ],
  },
  {
    id: "platform",
    label: "Platform",
    items: [
      { label: "API Keys", href: routes.apiKeys, icon: "KeyRound", permission: "apikey:read", description: "Generate and manage API keys" },
      { label: "Integrations", href: routes.integrations, icon: "Plug", permission: "integration:read", description: "Google, Microsoft, Slack, Stripe and more", keywords: ["slack", "google", "stripe", "twilio", "whatsapp", "razorpay", "teams", "meta"] },
      { label: "Notifications", href: routes.notifications, icon: "Bell", permission: "notification:read", description: "Notification center and channels", keywords: ["email", "sms", "push", "whatsapp"] },
    ],
  },
  {
    id: "monitoring",
    label: "Logs & data",
    items: [
      { label: "Activity Logs", href: routes.activity, icon: "Activity", permission: "activity:read", description: "Logins, user actions, API calls" },
      { label: "Audit Logs", href: routes.audit, icon: "ScrollText", permission: "audit:read", description: "Every data change with old and new values" },
      { label: "Storage", href: routes.storage, icon: "HardDrive", permission: "storage:read", description: "Documents, images, voice and knowledge files", keywords: ["files", "uploads", "documents"] },
    ],
  },
  {
    id: "administration",
    label: "Administration",
    items: [
      { label: "Billing", href: routes.billing, icon: "CreditCard", permission: "billing:read", description: "Plan, usage, invoices and payments", keywords: ["plan", "invoice", "subscription", "upgrade"] },
      { label: "Security", href: routes.security, icon: "Lock", permission: "security:read", description: "2FA, password policy, sessions, devices, IPs", keywords: ["2fa", "mfa", "sso", "password", "sessions", "ip", "devices"] },
      { label: "Developer", href: routes.developer, icon: "Code2", permission: "developer:access", description: "API docs, webhooks, tokens, logs", keywords: ["api", "sdk", "oauth", "tokens", "logs", "webhooks"] },
      { label: "Settings", href: routes.settings, icon: "Settings", permission: "settings:read", description: "Organization, workspace, localization, appearance, AI defaults", keywords: ["ai", "prompt", "localization", "appearance"] },
    ],
  },
];

/** Pages reachable from menus, search and in-page links but not the sidebar. */
export const secondaryNav: NavItem[] = [
  { label: "Webhooks", href: routes.webhooks, icon: "Webhook", permission: "webhook:read", description: "Endpoints, events and delivery logs" },
  { label: "My account", href: routes.account, icon: "UserRound", description: "Your profile, password, 2FA and sessions", keywords: ["profile", "password", "2fa"] },
];

/** @deprecated kept for older imports — settings now lives in the Administration group. */
export const dashboardFooterNav: NavItem[] = [];

export const allNavItems = (): NavItem[] => [...dashboardNav.flatMap((s) => s.items), ...secondaryNav];

/**
 * Left out of the Organization Dashboard's sidebar to keep it focused. The pages themselves and their
 * permissions are unchanged: they still open from search (Ctrl K), in-page links and the header.
 */
const SIDEBAR_HIDDEN: Partial<Record<AppRole, readonly string[]>> = {
  ORG_ADMIN: [routes.roles, routes.integrations, routes.notifications, routes.storage, routes.security],
};

/** Sidebar sections with the items this member may open (empty sections dropped). */
export function visibleNav(permissions: ReadonlySet<string>, role?: AppRole): NavSection[] {
  const hidden = (role && SIDEBAR_HIDDEN[role]) ?? [];
  return dashboardNav
    .map((s) => ({ ...s, items: s.items.filter((i) => !hidden.includes(i.href) && (!i.permission || permissions.has(i.permission))) }))
    .filter((s) => s.items.length > 0);
}

/** Organization, Workspace, Users, Departments and Teams pages. */
export const isOrganizationSection = (pathname: string) =>
  dashboardNav.some((s) => s.id === "organization" && s.items.some((i) => isNavItemActive(i, pathname)));

export function isNavItemActive(item: NavItem, pathname: string) {
  return item.exact ? pathname === item.href : matchesPrefix(pathname, item.href);
}

/** Breadcrumb trail for a dashboard path: Dashboard › <page>. */
export function breadcrumbFor(pathname: string): { label: string; href?: string }[] {
  const home = { label: "Dashboard", href: routes.dashboard };
  if (pathname === routes.dashboard) return [{ label: "Dashboard" }];
  const moduleItems = modules.map((m) => ({ label: m.name, href: modulePath(m.id) }));
  const item = [...allNavItems(), ...moduleItems].find((i) => !("exact" in i && i.exact) && matchesPrefix(pathname, i.href));
  if (item) {
    const deeper = pathname !== item.href;
    return [home, deeper ? { label: item.label, href: item.href } : { label: item.label }, ...(deeper ? [{ label: "Details" }] : [])];
  }
  return [home];
}
