import { branding } from "@/config/branding";
import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "@/shared/controllers/router";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@wavenexa/ui";
import { AppWindow, BookOpen, Code2, LayoutDashboard, ScrollText, Terminal, UserRound, Webhook } from "lucide-react";
import { PageShell, lazyOverlay, lazySection } from "@/shared";
import type { RevealedSecret } from "@/features/developer/apikeys/views/components/secret-reveal-dialog";
import { OverviewTab } from "@/features/developer/views/components/overview-tab";

const ReferenceTab = lazySection(() => import("@/features/developer/views/components/reference-tab").then((m) => m.ReferenceTab));
const SnippetsTab = lazySection(() => import("@/features/developer/views/components/snippets-tab").then((m) => m.SnippetsTab));
const OAuthAppsTab = lazySection(() => import("@/features/developer/views/components/oauth-apps-tab").then((m) => m.OAuthAppsTab));
const TokensTab = lazySection(() => import("@/features/developer/views/components/tokens-tab").then((m) => m.TokensTab));
const WebhookTestingTab = lazySection(() => import("@/features/developer/views/components/webhook-testing-tab").then((m) => m.WebhookTestingTab));
const LogsTab = lazySection(() => import("@/features/developer/views/components/logs-tab").then((m) => m.LogsTab));
const SecretRevealDialog = lazyOverlay(() => import("@/features/developer/apikeys/views/components/secret-reveal-dialog").then((m) => m.SecretRevealDialog), (p) => !!p.secret);

const TABS = [
  { value: "overview", label: "Overview", icon: LayoutDashboard },
  { value: "reference", label: "API reference", icon: BookOpen },
  { value: "snippets", label: "SDK & snippets", icon: Code2 },
  { value: "oauth", label: "OAuth apps", icon: AppWindow },
  { value: "tokens", label: "Access tokens", icon: UserRound },
  { value: "webhooks", label: "Webhook testing", icon: Webhook },
  { value: "logs", label: "Logs", icon: ScrollText },
] as const;
type TabValue = (typeof TABS)[number]["value"];

/** Developer portal: overview, API reference, snippets, OAuth apps, access tokens, webhook console and logs (`?tab=`). */
export function DeveloperPage() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const requested = params.get("tab");
  const tab: TabValue = TABS.some((t) => t.value === requested) ? (requested as TabValue) : "overview";
  const [secret, setSecret] = React.useState<RevealedSecret | null>(null);

  const setTab = React.useCallback(
    (next: string) => {
      const p = new URLSearchParams(params.toString());
      if (next === "overview") p.delete("tab");
      else p.set("tab", next);
      router.replace(p.size ? `${pathname}?${p}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  return (
    <PageShell
      title="Developer"
      description={`Build on ${branding.name}: API reference, code samples, OAuth apps, personal access tokens, webhook testing and request logs.`}
      icon={<Terminal />}
      permission="developer:access"
    >
      <Tabs value={tab} onValueChange={setTab}>
        <div className="-mx-1 overflow-x-auto px-1 pb-1 scrollbar-thin">
          <TabsList aria-label="Developer sections">
            {TABS.map(({ value, label, icon: Icon }) => (
              <TabsTrigger key={value} value={value} className="px-3">
                <Icon aria-hidden />
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value="overview">
          <OverviewTab onNavigate={setTab} />
        </TabsContent>
        <TabsContent value="reference">
          <ReferenceTab />
        </TabsContent>
        <TabsContent value="snippets">
          <SnippetsTab />
        </TabsContent>
        <TabsContent value="oauth">
          <OAuthAppsTab onSecret={setSecret} />
        </TabsContent>
        <TabsContent value="tokens">
          <TokensTab onSecret={setSecret} />
        </TabsContent>
        <TabsContent value="webhooks">
          <WebhookTestingTab />
        </TabsContent>
        <TabsContent value="logs">
          <LogsTab />
        </TabsContent>
      </Tabs>
      <SecretRevealDialog secret={secret} onClose={() => setSecret(null)} />
    </PageShell>
  );
}
