/**
 * The product modules. Each one appears three times in the platform: a public feature page
 * (`/features/<slug>`), a dashboard module (`/dashboard/<id>`) and an entry in the sidebar.
 *
 * Edge-safe: middleware.ts reads this to send signed-in visitors from a feature page straight to
 * the matching dashboard module.
 */
import type { IconName } from "@/lib/icons";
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
}

export const modules: readonly PlatformModule[] = [
  { id: "agents", slug: "ai-agents", name: "AI Agents", icon: "Bot", group: "engage", summary: "Design, test and publish AI agents for every channel." },
  { id: "voice", slug: "voice-ai", name: "Voice AI", icon: "AudioLines", group: "engage", summary: "Human-sounding inbound and outbound phone calls." },
  { id: "whatsapp", slug: "whatsapp-ai", name: "WhatsApp AI", icon: "MessageCircle", group: "engage", summary: "Conversational sales and support on WhatsApp." },
  { id: "crm", slug: "crm", name: "CRM", icon: "Contact", group: "engage", summary: "Contacts, deals and every conversation in one timeline." },
  { id: "knowledge", slug: "knowledge-ai", name: "Knowledge Platform", icon: "BookOpen", group: "intelligence", summary: "Manage organizational knowledge and retrieve cited context for AI employees." },
  { id: "analytics", slug: "analytics", name: "Analytics", icon: "ChartNoAxesCombined", group: "intelligence", summary: "Outcomes, quality and revenue across every channel." },
  { id: "workflows", slug: "workflow-automation", name: "Workflow Automation", icon: "Workflow", group: "automate", summary: "Connect agents to the systems you already run." },
];

export const moduleGroups: { id: ModuleGroup; label: string }[] = [
  { id: "engage", label: "Engage" },
  { id: "intelligence", label: "Intelligence" },
  { id: "automate", label: "Automate" },
];

export const modulePath = (id: ModuleId) => `${routes.dashboard}/${id}`;
export const featurePath = (m: PlatformModule) => routes.feature(m.slug);

export const getModule = (id: ModuleId) => modules.find((m) => m.id === id)!;
export const getModuleBySlug = (slug: string) => modules.find((m) => m.slug === slug);

/** `/features/voice-ai` (or anything below it) → `/dashboard/voice`. Null for any other path. */
export function dashboardPathForFeature(pathname: string): string | null {
  if (!matchesPrefix(pathname, routes.features)) return null;
  const slug = pathname.slice(routes.features.length + 1).split("/")[0];
  const mod = slug ? getModuleBySlug(slug) : undefined;
  return mod ? modulePath(mod.id) : null;
}

/** The module a dashboard path belongs to, for breadcrumbs and the active sidebar item. */
export function moduleForPath(pathname: string): PlatformModule | undefined {
  return modules.find((m) => matchesPrefix(pathname, modulePath(m.id)));
}
