/**
 * The product modules. Each one has a public feature page (`/features/<slug>`); the ones that are
 * built also have a dashboard (`dashboardPath`), linked from the app launcher and search. Modules
 * without one are not linked from the dashboard at all, so nobody lands on an empty page.
 *
 * No React or DOM: the route guard (src/shared/controllers/router/guards.ts) reads this to send signed-in visitors from a feature page straight to
 * the matching dashboard module.
 */
import type { IconName } from "@/shared/views/icons";
import { matchesPrefix, routes } from "./routes";

export type ModuleId = "agents" | "voice" | "whatsapp" | "crm" | "knowledge" | "workflows" | "analytics";
export type ModuleGroup = "engage" | "intelligence" | "automate";

export interface PlatformModule {
  id: ModuleId;
  /** Public URL segment: `/features/<slug>`. */
  slug: string;
  name: string;
  icon: IconName;
  group: ModuleGroup;
  /** One line, used in the sidebar tooltip, dashboard launcher and feature cards. */
  summary: string;
  /** Where the module lives in the dashboard, once it is built. */
  dashboardPath?: string;
}

export const modules: readonly PlatformModule[] = [
  { id: "agents", slug: "ai-agents", name: "Voice Agents", icon: "Bot", group: "engage", summary: "Design, test and publish AI agents for every channel." },
  { id: "voice", slug: "voice-ai", name: "Voice Studio", icon: "AudioLines", group: "engage", summary: "Human-sounding inbound and outbound phone calls.", dashboardPath: "/dashboard/voice" },
  { id: "whatsapp", slug: "whatsapp-ai", name: "WhatsApp AI", icon: "MessageCircle", group: "engage", summary: "Conversational sales and support on WhatsApp." },
  { id: "crm", slug: "crm", name: "CRM", icon: "Contact", group: "engage", summary: "Contacts, deals and every conversation in one timeline." },
  { id: "knowledge", slug: "knowledge-ai", name: "Knowledge Intelligence", icon: "BookOpen", group: "intelligence", summary: "Manage organizational knowledge and retrieve cited context for AI employees.", dashboardPath: "/dashboard/knowledge" },
  { id: "analytics", slug: "analytics", name: "Analytics", icon: "ChartNoAxesCombined", group: "intelligence", summary: "Outcomes, quality and revenue across every channel." },
  { id: "workflows", slug: "workflow-automation", name: "AI Workflow Automation", icon: "Workflow", group: "automate", summary: "Connect agents to the systems you already run." },
];

export const moduleGroups: { id: ModuleGroup; label: string }[] = [
  { id: "engage", label: "Engage" },
  { id: "intelligence", label: "Intelligence" },
  { id: "automate", label: "Automate" },
];

/** The module's dashboard, or null while it is not built yet. */
export const modulePath = (id: ModuleId): string | null => getModule(id).dashboardPath ?? null;
/** Modules that have a dashboard. */
export const liveModules = (): PlatformModule[] => modules.filter((m) => m.dashboardPath);
export const featurePath = (m: PlatformModule) => routes.feature(m.slug);

export const getModule = (id: ModuleId) => modules.find((m) => m.id === id)!;
export const getModuleBySlug = (slug: string) => modules.find((m) => m.slug === slug);

/** `/features/voice-ai` (or anything below it) → `/dashboard/voice`. Null for any other path. */
export function dashboardPathForFeature(pathname: string): string | null {
  if (!matchesPrefix(pathname, routes.features)) return null;
  const slug = pathname.slice(routes.features.length + 1).split("/")[0];
  const mod = slug ? getModuleBySlug(slug) : undefined;
  return mod?.dashboardPath ?? null;
}

/** The module a dashboard path belongs to, for breadcrumbs and the active sidebar item. */
export function moduleForPath(pathname: string): PlatformModule | undefined {
  return liveModules().find((m) => matchesPrefix(pathname, m.dashboardPath!));
}
