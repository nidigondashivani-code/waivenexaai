"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@wavenexa/ui-components";
import { AppWindow, BookOpen, Code2, LayoutDashboard, ScrollText, Terminal, UserRound, Webhook } from "lucide-react";
import { PanelSkeleton } from "@/components/lazy";
import { PageShell } from "../../shared";
import { SecretRevealDialog, type RevealedSecret } from "../../apikeys/components/secret-reveal-dialog";
import { OverviewTab } from "./overview-tab";

// Only one tab shows at a time: the default tab stays in the page chunk, the others load when first opened.
const LogsTab = dynamic(() => import("./logs-tab").then((m) => m.LogsTab), { loading: () => <PanelSkeleton rows={5} label="Loading logs" /> });
const OAuthAppsTab = dynamic(() => import("./oauth-apps-tab").then((m) => m.OAuthAppsTab), { loading: () => <PanelSkeleton rows={5} label="Loading OAuth apps" /> });
const ReferenceTab = dynamic(() => import("./reference-tab").then((m) => m.ReferenceTab), { loading: () => <PanelSkeleton rows={5} label="Loading API reference" /> });
const SnippetsTab = dynamic(() => import("./snippets-tab").then((m) => m.SnippetsTab), { loading: () => <PanelSkeleton rows={5} label="Loading snippets" /> });
const TokensTab = dynamic(() => import("./tokens-tab").then((m) => m.TokensTab), { loading: () => <PanelSkeleton rows={5} label="Loading access tokens" /> });
const WebhookTestingTab = dynamic(() => import("./webhook-testing-tab").then((m) => m.WebhookTestingTab), { loading: () => <PanelSkeleton rows={5} label="Loading webhook testing" /> });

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
      description="Build on WaiveNexa AI: API reference, code samples, OAuth apps, personal access tokens, webhook testing and request logs."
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
