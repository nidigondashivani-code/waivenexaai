import { branding } from "@/config/branding";
/**
 * Every URL of the platform. Layouts and pages are lazy route modules, so each page ships as its own
 * chunk and the dashboard shell, the auth card and the marketing chrome are only downloaded where used.
 *
 *   /                                   marketing layout (navbar + footer)
 *   /features, /features/:slug
 *   /login, /register, /verify-email,   auth layout (AuthLayout)
 *   /forgot-password, /reset-password,
 *   /auth/callback, /invite, /onboarding
 *   /dashboard/**                       dashboard layout (DashboardShell); /dashboard/voice/** adds the voice player
 *   /dashboard/subscription-required    where a locked organization (no usable subscription) is sent
 *   *                                   not found
 *
 * The guard route at the top runs src/shared/controllers/router/guards.ts before every navigation (session redirects
 * and old URLs). Titles and descriptions are declared here in `handle.meta` (src/shared/controllers/router/metadata.ts).
 */
import * as React from "react";
import { createBrowserRouter, data, redirect, type RouteObject } from "react-router";
import { PageSkeleton } from "@/shared/views/components/lazy";
import { featurePath, getModuleBySlug } from "@/config/modules";
import { routes as paths } from "@/config/routes";
import { getFeaturePage } from "@/app/marketing/models/constants/feature-pages";
import type { RouteHandle } from "@/shared/controllers/router/document-meta";
import { routeRedirect, hasSessionHintCookie, subscriptionLockRedirect } from "@/shared/controllers/router/guards";
import { isSubscriptionLocked } from "@/services/auth/subscription-lock";
import type { Metadata } from "@/shared/controllers/router/metadata";
import { registerRoutesForPrefetch } from "@/shared/controllers/router/prefetch";
import { rootMetadata } from "@/config/seo";
import { knowledgePages, type KnowledgePage } from "@/features/knowledge-platform/models/constants/navigation";
import { AuthError, DashboardError, MarketingError, RootBoundary } from "./boundaries";
import NotFound from "./not-found";
import { RootLayout } from "@/layouts/root-layout";

type Lazy = NonNullable<RouteObject["lazy"]>;

/** A lazy route whose module default-exports the route component. */
const route = (load: () => Promise<{ default: React.ComponentType }>): Lazy => async () => ({ Component: (await load()).default });

/** A dashboard page: the page component from its module, inside the route-level Suspense fallback. */
const page = (load: () => Promise<React.ComponentType>): Lazy => async () => {
  const Page = await load();
  return {
    Component: function DashboardRoute() {
      return (
        <React.Suspense fallback={<PageSkeleton />}>
          <Page />
        </React.Suspense>
      );
    },
  };
};

const meta = (m: Metadata): RouteHandle => ({ meta: m });
const titled = (title: string) => meta({ title });

export const notFoundMetadata: Metadata = { title: "Page not found", robots: { index: false, follow: false } };

const isKnowledgeSection = (section: string | undefined): section is KnowledgePage =>
  !!section && Object.hasOwn(knowledgePages, section) && section !== "dashboard";

const notFound = () => data(null, { status: 404 });

const featureMetadata = (slug: string | undefined): Metadata => {
  const mod = slug ? getModuleBySlug(slug) : undefined;
  if (!mod) return notFoundMetadata;
  const content = getFeaturePage(mod.id);
  const title = `${mod.name}: ${content.tagline}`;
  const url = featurePath(mod);
  return {
    title,
    description: content.description,
    canonical: url,
    openGraph: { type: "website", url, title, description: content.description },
    twitter: { card: "summary_large_image", title, description: content.description },
  };
};

const featuresTitle = "Products: AI agents, voice, WhatsApp, CRM and more";
const featuresDescription =
  `Explore ${branding.name} Voice Agents, Voice Studio, Knowledge Intelligence, AI Workflows and conversation analytics.`;

const marketing: RouteObject = {
  lazy: route(() => import("@/layouts/marketing-layout")),
  children: [
    {
      errorElement: <MarketingError />,
      children: [
        { index: true, handle: meta({ canonical: "/", openGraph: { url: "/" } }), lazy: route(() => import("@/app/marketing/controllers/pages/home-page")) },
        {
          path: "features",
          handle: meta({
            title: featuresTitle,
            description: featuresDescription,
            canonical: paths.features,
            openGraph: { type: "website", url: paths.features, title: featuresTitle, description: featuresDescription },
          }),
          lazy: route(() => import("@/app/marketing/controllers/pages/features-page")),
        },
        {
          path: "features/:slug",
          // Only the registered modules have a page; any other slug is a 404.
          loader: ({ params }) => {
            if (!getModuleBySlug(params.slug ?? "")) throw notFound();
            return null;
          },
          handle: { meta: (params) => featureMetadata(params.slug) } satisfies RouteHandle,
          lazy: route(() => import("@/app/marketing/controllers/pages/feature-page")),
        },
        {
          path: "subscription/success",
          handle: meta({ title: "Subscription Activated", robots: { index: false } }),
          lazy: route(() => import("@/features/foundation/billing/controllers/pages/subscription-success-page")),
        },
        {
          path: "subscription/cancel",
          handle: meta({ title: "Payment Cancelled", robots: { index: false } }),
          lazy: route(() => import("@/features/foundation/billing/controllers/pages/subscription-cancel-page")),
        },
      ],
    },
  ],
};

const auth: RouteObject = {
  lazy: route(() => import("@/layouts/auth-layout")),
  children: [
    {
      errorElement: <AuthError />,
      children: [
        { path: "login", handle: meta({ title: "Sign in", canonical: "/login" }), lazy: route(() => import("@/modules/authentication/pages/LoginPage")) },
        { path: "register", handle: meta({ title: "Create your account", canonical: "/register" }), lazy: route(() => import("@/modules/authentication/pages/RegisterPage")) },
        { path: "verify-email", handle: meta({ title: "Verify your email", robots: { index: false } }), lazy: route(() => import("@/features/authentication/controllers/pages/verify-email-page")) },
        { path: "forgot-password", handle: meta({ title: "Reset your password", robots: { index: false } }), lazy: route(() => import("@/features/authentication/controllers/pages/forgot-password-page")) },
        { path: "reset-password", handle: meta({ title: "Choose a new password", robots: { index: false } }), lazy: route(() => import("@/features/authentication/controllers/pages/reset-password-page")) },
        { path: "auth/callback", handle: meta({ title: "Signing in", robots: { index: false } }), lazy: route(() => import("@/features/authentication/controllers/pages/oauth-callback-page")) },
        { path: "invite", handle: meta({ title: "Join your team", robots: { index: false, follow: false } }), lazy: route(() => import("@/features/authentication/controllers/pages/invite-page")) },
        { path: "onboarding", handle: meta({ title: "Set up your organization", robots: { index: false } }), lazy: route(() => import("@/features/authentication/controllers/pages/onboarding-page")) },
        { path: "platform/login", handle: meta({ title: "Platform administrator sign in", robots: { index: false } }), lazy: route(() => import("@/modules/authentication/pages/LoginPage")) },
      ],
    },
  ],
};

const voice: RouteObject = {
  path: "voice",
  lazy: route(() => import("@/layouts/voice-layout")),
  children: [
    { index: true, handle: titled("Voice Studio"), lazy: page(() => import("@/features/voice-platform/dashboard").then((m) => m.VoiceDashboardPage)) },
    { path: "sector", handle: titled("Sector Workspace"), lazy: page(() => import("@/features/voice-platform/sectors").then((m) => m.SectorWorkspacePage)) },
    { path: "providers", handle: titled("Voice Providers"), lazy: page(() => import("@/features/voice-platform/providers/manager").then((m) => m.VoiceProvidersPage)) },
    { path: "library", handle: titled("Voice Library"), lazy: page(() => import("@/features/voice-platform/library").then((m) => m.VoiceLibraryPage)) },
    { path: "profiles", handle: titled("Voice Profiles"), lazy: page(() => import("@/features/voice-platform/profiles").then((m) => m.VoiceProfilesPage)) },
    { path: "agents", handle: titled("Voice Agents"), lazy: page(() => import("@/features/voice-platform/agents/controllers/pages/agents-page").then((m) => m.VoiceAgentsPage)) },
    { path: "agents/new", handle: titled("New voice agent"), lazy: page(() => import("@/features/voice-platform/agents/views/components/agent-builder").then((m) => m.AgentBuilderPage)) },
    { path: "agents/:agentId", handle: titled("Voice agent"), lazy: route(() => import("./dashboard/voice-agent")) },
    { path: "cloning", handle: titled("Voice Cloning"), lazy: page(() => import("@/features/voice-platform/cloning").then((m) => m.VoiceCloningPage)) },
    { path: "changer", handle: titled("Voice Customization"), lazy: page(() => import("@/features/voice-platform/voice-changer").then((m) => m.VoiceChangerPage)) },
    { path: "calls", handle: titled("Call Engine"), lazy: page(() => import("@/features/voice-platform/call-engine").then((m) => m.CallEnginePage)) },
    { path: "conversations", handle: titled("Conversation Intelligence"), lazy: page(() => import("@/features/voice-platform/conversation/controllers/pages/conversations-page").then((m) => m.ConversationsPage)) },
    { path: "conversations/:conversationId", handle: titled("Conversation"), lazy: route(() => import("./dashboard/voice-conversation")) },
    { path: "recordings", handle: titled("Recordings"), lazy: page(() => import("@/features/voice-platform/recordings").then((m) => m.RecordingsPage)) },
    { path: "analytics", handle: titled("Voice Analytics"), lazy: page(() => import("@/features/voice-platform/analytics").then((m) => m.VoiceAnalyticsPage)) },
    { path: "knowledge", handle: titled("Knowledge"), lazy: route(() => import("./dashboard/voice-knowledge")) },
    { path: "workflow", handle: titled("AI Workflow Automation"), lazy: page(() => import("@/features/voice-platform/workflow").then((m) => m.VoiceWorkflowPage)) },
    { path: "settings", handle: titled("Voice Settings"), lazy: page(() => import("@/features/voice-platform/settings").then((m) => m.VoiceSettingsPage)) },
  ],
};

const dashboard: RouteObject = {
  path: "dashboard",
  // Titles below are put into this template; the default covers any page without its own.
  handle: meta({ title: { default: "Dashboard", template: `%s · ${branding.name}` }, robots: { index: false, follow: false } }),
  lazy: route(() => import("@/layouts/dashboard-layout")),
  children: [
    {
      errorElement: <DashboardError />,
      children: [
        { path: "admin", handle: titled("Owner Dashboard"), lazy: page(() => import("@/features/dashboard").then((m) => m.DashboardPage)) },
        { path: "employee", handle: titled("Employee Dashboard"), lazy: page(() => import("@/features/dashboard").then((m) => m.DashboardPage)) },
        { path: "admin/website", handle: titled("Landing Page CMS"), lazy: page(() => import("@/features/super-admin/website-cms").then((m) => m.WebsiteCmsPage)) },
        { index: true, handle: titled("Dashboard"), lazy: page(() => import("@/features/dashboard").then((m) => m.DashboardPage)) },
        { path: "account", handle: titled("My account"), lazy: page(() => import("@/features/authentication/account").then((m) => m.AccountPage)) },
        { path: "activity", handle: titled("Activity Logs"), lazy: page(() => import("@/features/foundation/activity").then((m) => m.ActivityPage)) },
        { path: "api-keys", handle: titled("API Keys"), lazy: page(() => import("@/features/developer/apikeys").then((m) => m.ApiKeysPage)) },
        { path: "audit", handle: titled("Audit Logs"), lazy: page(() => import("@/features/foundation/audit").then((m) => m.AuditPage)) },
        { path: "billing", handle: titled("Billing"), lazy: page(() => import("@/features/foundation/billing").then((m) => m.BillingPage)) },
        { path: "subscription-required", handle: titled("Subscription required"), lazy: page(() => import("@/features/foundation/billing").then((m) => m.SubscriptionRequiredPage)) },
        { path: "departments", handle: titled("Departments"), lazy: page(() => import("@/features/organization/departments").then((m) => m.DepartmentsPage)) },
        { path: "developer", handle: titled("Developer"), lazy: page(() => import("@/features/developer").then((m) => m.DeveloperPage)) },
        { path: "integrations", handle: titled("Integrations"), lazy: page(() => import("@/features/foundation/integrations").then((m) => m.IntegrationsPage)) },
        { path: "notifications", handle: titled("Notifications"), lazy: page(() => import("@/features/notifications").then((m) => m.NotificationsPage)) },
        { path: "organization", handle: titled("Organization"), lazy: page(() => import("@/features/organization").then((m) => m.OrganizationPage)) },
        { path: "permissions", handle: titled("Permissions"), lazy: page(() => import("@/features/foundation/permissions").then((m) => m.PermissionsPage)) },
        { path: "roles", handle: titled("Roles"), lazy: page(() => import("@/features/foundation/roles").then((m) => m.RolesPage)) },
        { path: "security", handle: titled("Security"), lazy: page(() => import("@/features/foundation/security").then((m) => m.SecurityPage)) },
        { path: "settings", handle: titled("Settings"), lazy: page(() => import("@/features/settings").then((m) => m.SettingsPage)) },
        { path: "storage", handle: titled("Storage"), lazy: page(() => import("@/features/foundation/storage").then((m) => m.StoragePage)) },
        { path: "teams", handle: titled("Teams"), lazy: page(() => import("@/features/organization/teams").then((m) => m.TeamsPage)) },
        { path: "users", handle: titled("Users"), lazy: page(() => import("@/features/organization/users").then((m) => m.UsersPage)) },
        { path: "webhooks", handle: titled("Webhooks"), lazy: page(() => import("@/features/developer/webhooks").then((m) => m.WebhooksPage)) },
        { path: "workspaces", handle: titled("Workspaces"), lazy: page(() => import("@/features/organization/workspaces").then((m) => m.WorkspacesPage)) },
        { path: "knowledge", handle: titled("Knowledge Intelligence"), lazy: route(() => import("./dashboard/knowledge")) },
        {
          path: "knowledge/:section",
          loader: ({ params }) => {
            if (!isKnowledgeSection(params.section)) throw notFound();
            return null;
          },
          handle: {
            meta: (params) => (isKnowledgeSection(params.section) ? { title: knowledgePages[params.section][0] } : notFoundMetadata),
          } satisfies RouteHandle,
          lazy: route(() => import("./dashboard/knowledge")),
        },
        voice,
      ],
    },
  ],
};

/** The route tree (exported for tests, which render it in a memory router). */
export const appRoutes: RouteObject[] = [
  {
    element: <RootLayout />,
    handle: meta(rootMetadata),
    children: [
      {
        id: "guard",
        // Session redirects and old URLs, before any page code downloads. Runs on every navigation.
        loader: ({ request }) => {
          const url = new URL(request.url);
          const to = routeRedirect(url.pathname, url.search, hasSessionHintCookie(document.cookie));
          if (to) throw redirect(to);
          // A locked organization (trial ended, no usable plan) only opens billing, the account page and the upgrade page.
          const locked = subscriptionLockRedirect(url.pathname, isSubscriptionLocked());
          if (locked) throw redirect(locked);
          return null;
        },
        shouldRevalidate: () => true,
        HydrateFallback: () => null,
        errorElement: <RootBoundary />,
        children: [
          marketing,
          auth,
          dashboard,
          { path: "platform/dashboard", handle: titled("GAVOX Platform"), lazy: route(() => import("@/features/super-admin/controllers/pages/super-admin-page")) },
          { path: "platform/website", handle: titled("Landing Page CMS"), lazy: page(() => import("@/features/super-admin/website-cms").then((m) => m.WebsiteCmsPage)) },
          { path: "admin", handle: titled("Super Admin"), lazy: route(() => import("@/features/super-admin/controllers/pages/super-admin-page")) },
          { path: "admin/login", handle: titled("Super Admin Sign In"), lazy: route(() => import("@/features/super-admin/controllers/pages/super-admin-login-page")) },
          { path: "*", handle: meta(notFoundMetadata), Component: NotFound },
        ],
      },
    ],
  },
];

export function createAppRouter() {
  registerRoutesForPrefetch(appRoutes);
  return createBrowserRouter(appRoutes);
}
