/**
 * Dashboard navigation: the Foundation platform. Plain data (icon names, not components) so it can
 * be tested and reused by the sidebar, breadcrumbs, global search and the command palette.
 *
 * Business modules (AI Agents, Voice AI, CRM …) are not in the sidebar: they open from the Apps
 * launcher in the header and consume this foundation rather than duplicating it.
 */
import type { IconName } from "@/shared/views/icons";
import type { AppRole } from "@/services/auth/roles";
import { matchesPrefix, routes } from "./routes";
import { liveModules } from "./modules";
import { isKnowledgePath, knowledgeNav, knowledgePath } from "@/features/knowledge-platform/models/constants/navigation";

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
  appRoles?: readonly AppRole[];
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
  {
    id: "super-admin",
    label: "GAVOX Platform",
    items: [
      { label: "Landing Page CMS", href: routes.superAdminWebsite, icon: "Globe", appRoles: ["SUPER_ADMIN"], description: "Manage landing page content, publishing, media and SEO", keywords: ["cms", "website", "hero", "features", "faq", "blog"] },
    ],
  },
];

/** Pages reachable from menus, search and in-page links but not the sidebar. */
export const secondaryNav: NavItem[] = [
  { label: "Webhooks", href: routes.webhooks, icon: "Webhook", permission: "webhook:read", description: "Endpoints, events and delivery logs" },
  { label: "My account", href: routes.account, icon: "UserRound", description: "Your profile, password, 2FA and sessions", keywords: ["profile", "password", "2fa"] },
];

/**
 * Voice Platform navigation: replaces the foundation sections in the sidebar on /dashboard/voice/*.
 * Order follows the Voice Platform spec.
 */
const V = routes.voice;
export const voiceNav: NavSection[] = [
  { id: "voice-overview", label: "Voice Studio", items: [{ label: "Dashboard", href: V.root, icon: "LayoutDashboard", exact: true, permission: "voice:read", description: "Voice agents, calls, usage and provider health", keywords: ["voice", "voice ai", "voice platform"] }] },
  {
    id: "voice-voices",
    label: "Voice Studio",
    items: [
      { label: "Voice Providers", href: V.providers, icon: "Server", permission: "voice:read", description: "ElevenLabs and future providers: keys, health, latency, cost", keywords: ["elevenlabs", "provider", "tts", "api key"] },
      { label: "Voice Library", href: V.library, icon: "Library", permission: "voice:read", description: "Browse, filter, preview and favorite voices", keywords: ["voices", "tts", "preview"] },
      { label: "Voice Profiles", href: V.profiles, icon: "SlidersHorizontal", permission: "voice:read", description: "Reusable voice configurations", keywords: ["pitch", "speed", "stability", "pronunciation"] },
    ],
  },
  {
    id: "voice-build",
    label: "Build",
    items: [
      { label: "Sector Workspace", href: V.sector, icon: "Network", permission: "voice:read", description: "Your department's agents, voices and knowledge", keywords: ["department", "sales", "marketing", "support", "hr", "finance"] },
      { label: "Voice Agents", href: V.agents, icon: "Bot", permission: "voice:read", description: "AI voice employees: build, test and publish", keywords: ["receptionist", "sales agent", "support agent", "ai employee"] },
      { label: "Voice Cloning", href: V.cloning, icon: "Mic", permission: "voice:read", description: "Clone voices from uploaded or recorded audio", keywords: ["clone", "record"] },
      { label: "Voice Customization", href: V.changer, icon: "WandSparkles", permission: "voice:read", description: "Voice transformation presets", keywords: ["transform", "pitch", "accent", "noise"] },
    ],
  },
  {
    id: "voice-operations",
    label: "Operations",
    items: [
      { label: "Call Engine", href: V.calls, icon: "PhoneCall", permission: "voice:read", description: "Calls, queue, routing, voicemail and retries", keywords: ["calls", "queue", "routing", "voicemail", "outbound"] },
      { label: "Conversation Intelligence", href: V.conversations, icon: "MessagesSquare", permission: "voice:read", description: "Transcripts, sentiment, intents and AI decisions", keywords: ["transcripts", "sentiment"] },
      { label: "Recordings", href: V.recordings, icon: "Disc3", permission: "voice:read", description: "Call recordings and retention", keywords: ["audio", "recordings"] },
      { label: "Voice Analytics", href: V.analytics, icon: "ChartNoAxesCombined", permission: "voice:read", description: "Calls, success, CSAT, usage, cost and latency", keywords: ["reports", "metrics"] },
    ],
  },
  {
    id: "voice-intelligence",
    label: "Intelligence",
    items: [
      { label: "Agent knowledge sources", href: V.knowledge, icon: "BookOpen", permission: "voice:read", description: "Knowledge sources connected to voice agents", keywords: ["rag", "faq", "documents", "policies"] },
      { label: "AI Workflows", href: V.workflow, icon: "Workflow", permission: "voice:read", description: "Voice agent pipelines: knowledge, tools, APIs, output", keywords: ["pipeline", "automation", "tools"] },
    ],
  },
  { id: "voice-config", label: "Configuration", items: [{ label: "Voice Settings", href: V.settings, icon: "Settings", permission: "voice:read", description: "Defaults, fallback, recording, streaming, cache, policies", keywords: ["voice settings", "pronunciation", "policies"] }] },
];

export const isVoicePath = (pathname: string) => matchesPrefix(pathname, routes.voice.root);

/** @deprecated kept for older imports — settings now lives in the Administration group. */
export const dashboardFooterNav: NavItem[] = [];

const voiceItems = () => voiceNav.flatMap((s) => s.items).map((i) => (i.href === routes.voice.root ? { ...i, label: "Voice Studio" } : i));

export const allNavItems = (): NavItem[] => [...dashboardNav.flatMap((s) => s.items), ...secondaryNav, ...voiceItems(),
  ...knowledgeNav.map((item) => item.href === knowledgePath ? { ...item, label: "Knowledge Intelligence" } : item)];

/**
 * Left out of the Organization Dashboard's sidebar to keep it focused. The pages themselves and their
 * permissions are unchanged: they still open from search (Ctrl K), in-page links and the header.
 */
const SIDEBAR_HIDDEN: Partial<Record<AppRole, readonly string[]>> = {
  OWNER: [routes.roles, routes.integrations, routes.notifications, routes.storage, routes.security],
};

/** Sidebar sections with the items this member may open (empty sections dropped). */
export function visibleNav(permissions: ReadonlySet<string>, role?: AppRole | null, sections: NavSection[] = dashboardNav): NavSection[] {
  const hidden = (role && SIDEBAR_HIDDEN[role]) ?? [];
  return sections
    .map((s) => ({ ...s, items: s.items.filter((i) => !hidden.includes(i.href) && (!i.appRoles || (role && i.appRoles.includes(role))) && (!i.permission || permissions.has(i.permission))) }))
    .filter((s) => s.items.length > 0);
}

/** Organization, Workspace, Users, Departments and Teams pages. */
export const isOrganizationSection = (pathname: string) =>
  dashboardNav.some((s) => s.id === "organization" && s.items.some((i) => isNavItemActive(i, pathname)));

export function isNavItemActive(item: NavItem, pathname: string) {
  const path = pathname.toLowerCase().replace(/\/+$/, "");
  return item.exact ? path === item.href : matchesPrefix(path, item.href);
}

/** Match the most specific menu entry, including detail URLs under a section. */
export function dashboardPermission(pathname: string) {
  return allNavItems()
    .filter((item) => isNavItemActive(item, pathname))
    .sort((a, b) => b.href.length - a.href.length)[0]?.permission;
}

/** Breadcrumb trail for a dashboard path: Dashboard › <page>. */
export function breadcrumbFor(pathname: string): { label: string; href?: string }[] {
  const home = { label: "Dashboard", href: routes.dashboard };
  if (pathname === routes.dashboard) return [{ label: "Dashboard" }];
  if (isKnowledgePath(pathname)) {
    const root = { label: "Knowledge Intelligence", href: knowledgePath };
    const item = knowledgeNav.find((entry) => entry.href === pathname && entry.href !== knowledgePath);
    return item ? [root, { label: item.label }] : [home, { label: root.label }];
  }
  if (isVoicePath(pathname)) {
    // The voice sidebar has "Back to Foundation", so the trail starts at the platform (it must fit the top bar).
    const root = { label: "Voice Studio", href: routes.voice.root };
    if (pathname === routes.voice.root) return [home, { label: root.label }];
    const item = voiceItems().find((i) => i.href !== routes.voice.root && matchesPrefix(pathname, i.href));
    if (!item) return [home, root];
    const deeper = pathname !== item.href;
    return [root, deeper ? { label: item.label, href: item.href } : { label: item.label }, ...(deeper ? [{ label: pathname.endsWith("/new") ? "New" : "Details" }] : [])];
  }
  const moduleItems = liveModules().map((m) => ({ label: m.name, href: m.dashboardPath! }));
  const item = [...allNavItems(), ...moduleItems].find((i) => !("exact" in i && i.exact) && matchesPrefix(pathname, i.href));
  if (item) {
    const deeper = pathname !== item.href;
    return [home, deeper ? { label: item.label, href: item.href } : { label: item.label }, ...(deeper ? [{ label: "Details" }] : [])];
  }
  return [home];
}
