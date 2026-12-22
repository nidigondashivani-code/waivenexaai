import * as React from "react";
import { Link } from "@/shared/controllers/router";
import { Button, Tabs, TabsContent, TabsList, TabsTrigger } from "@wavenexa/ui";
import { ArrowRight, Bell, Building2, Layers, Settings, ShieldCheck } from "lucide-react";
import { routes } from "@/config/routes";
import { Can, PageShell, SectionCard, lazySection } from "@/shared";
import { useSecurityScore } from "@/features/foundation/security/services/api";
import { SecurityScoreRing } from "@/features/foundation/security/views/components/overview-tab";
import { useTabParam } from "@/features/foundation/security/views/components/use-tab-param";

const BrandingTab = lazySection(() => import("@/features/organization/views/components/branding-tab").then((m) => m.BrandingTab));
const LocalizationTab = lazySection(() => import("@/features/organization/views/components/localization-tab").then((m) => m.LocalizationTab));
const AiDefaultsTab = lazySection(() => import("@/features/settings/views/components/ai-defaults-tab").then((m) => m.AiDefaultsTab));

const TABS = ["organization", "workspace", "localization", "appearance", "notifications", "security", "ai"] as const;
const LABELS: Record<(typeof TABS)[number], string> = {
  organization: "Organization",
  workspace: "Workspace",
  localization: "Localization",
  appearance: "Appearance",
  notifications: "Notifications",
  security: "Security",
  ai: "AI defaults",
};

function LinkCard({ icon, title, description, href, cta, children }: { icon: React.ReactNode; title: string; description: string; href: string; cta: string; children?: React.ReactNode }) {
  return (
    <SectionCard
      title={
        <span className="flex items-center gap-2">
          <span className="text-muted-foreground [&_svg]:size-5">{icon}</span>
          {title}
        </span>
      }
      description={description}
      action={
        <Button asChild size="sm" variant="outline" rightIcon={<ArrowRight />}>
          <Link href={href}>{cta}</Link>
        </Button>
      }
    >
      {children}
    </SectionCard>
  );
}

function SecuritySummary() {
  const { data } = useSecurityScore();
  if (!data) return null;
  const open = data.factors.filter((f) => !f.passed);
  return (
    <div className="flex flex-wrap items-center gap-4 sm:gap-6">
      <SecurityScoreRing score={data.score} size={112} />
      <div className="grid min-w-0 flex-1 gap-1 text-sm">
        <p className="font-semibold">{open.length === 0 ? "Every security check passes." : `${open.length} check${open.length === 1 ? "" : "s"} to improve:`}</p>
        <ul className="list-disc pl-5 text-muted-foreground">
          {open.slice(0, 4).map((f) => (
            <li key={f.key}>{f.label}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Settings hub: organization-wide defaults, with shortcuts to the modules that own each area. */
export function SettingsPage() {
  const [tab, setTab] = useTabParam(TABS, "organization");
  return (
    <PageShell title="Settings" description="Organization-wide defaults and preferences." icon={<Settings />} permission="settings:read">
      <Tabs value={tab} onValueChange={setTab} variant="underline">
        <TabsList aria-label="Settings sections" className="max-w-full overflow-x-auto">
          {TABS.map((t) => (
            <TabsTrigger key={t} value={t}>
              {LABELS[t]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="organization" className="pt-2">
          <LinkCard
            icon={<Building2 />}
            title="Organization profile"
            description="Name, legal details, logo, business hours, locations and ownership."
            href={routes.organization}
            cta="Open organization"
          />
        </TabsContent>
        <TabsContent value="workspace" className="pt-2">
          <LinkCard
            icon={<Layers />}
            title="Workspaces"
            description="Create and manage workspaces, their members and defaults."
            href={routes.workspaces}
            cta="Open workspaces"
          />
        </TabsContent>
        <TabsContent value="localization" className="pt-2">
          <Can permission="org:read" fallback={<NoAccess what="localization" />}>
            <LocalizationTab />
          </Can>
        </TabsContent>
        <TabsContent value="appearance" className="pt-2">
          <Can permission="org:read" fallback={<NoAccess what="appearance" />}>
            <BrandingTab />
          </Can>
        </TabsContent>
        <TabsContent value="notifications" className="pt-2">
          <LinkCard
            icon={<Bell />}
            title="Notifications"
            description="Choose which events notify you, and through which channels."
            href={routes.notifications}
            cta="Open notifications"
          />
        </TabsContent>
        <TabsContent value="security" className="pt-2">
          <LinkCard
            icon={<ShieldCheck />}
            title="Security"
            description="Two-factor authentication, password and session rules, IP rules, domains and single sign-on."
            href={routes.security}
            cta="Open security"
          >
            <Can permission="security:read">
              <SecuritySummary />
            </Can>
          </LinkCard>
        </TabsContent>
        <TabsContent value="ai" className="pt-2">
          <AiDefaultsTab />
        </TabsContent>
      </Tabs>
    </PageShell>
  );
}

function NoAccess({ what }: { what: string }) {
  return (
    <SectionCard title="No access" description={`Ask an organization admin for access to the ${what} settings.`} />
  );
}
