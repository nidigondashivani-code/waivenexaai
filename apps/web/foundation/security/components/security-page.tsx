"use client";

import * as React from "react";
import { Skeleton, Tabs, TabsContent, TabsList, TabsTrigger } from "@wavenexa/ui-components";
import { ShieldCheck } from "lucide-react";
import { ErrorState, PageShell } from "../../shared";
import { useSecuritySettings } from "../api";
import { AuthenticationTab } from "./authentication-tab";
import { DomainsTab } from "./domains-tab";
import { IpRulesTab } from "./ip-rules-tab";
import { LoginHistoryTab } from "./login-history-tab";
import { OverviewTab } from "./overview-tab";
import { SessionsTab } from "./sessions-tab";
import { SsoTab } from "./sso-tab";
import { useTabParam } from "./use-tab-param";

const TABS = ["overview", "authentication", "sessions", "login-history", "ip-rules", "domains", "sso"] as const;
const LABELS: Record<(typeof TABS)[number], string> = {
  overview: "Overview",
  authentication: "Authentication",
  sessions: "Sessions & devices",
  "login-history": "Login history",
  "ip-rules": "IP rules",
  domains: "Domains",
  sso: "SSO",
};

/** Security: score, sign-in policy, member sessions, login history, IP rules, domains and SSO. */
export function SecurityPage() {
  const [tab, setTab] = useTabParam(TABS, "overview");
  const settings = useSecuritySettings();

  const withSettings = (render: (s: NonNullable<typeof settings.data>) => React.ReactNode) => {
    if (settings.isLoading) return <Skeleton className="h-96 rounded-2xl" />;
    if (settings.error || !settings.data) return <ErrorState error={settings.error} onRetry={() => settings.refetch()} />;
    return render(settings.data);
  };

  return (
    <PageShell
      title="Security"
      description="Protect sign-in to your organization: two-factor authentication, password and session rules, IP rules, domains and single sign-on."
      icon={<ShieldCheck />}
      permission="security:read"
    >
      <Tabs value={tab} onValueChange={setTab} variant="underline">
        <TabsList aria-label="Security sections" className="max-w-full overflow-x-auto">
          {TABS.map((t) => (
            <TabsTrigger key={t} value={t}>
              {LABELS[t]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="overview" className="pt-2">
          <OverviewTab onTab={setTab} />
        </TabsContent>
        <TabsContent value="authentication" className="pt-2">
          {withSettings((s) => <AuthenticationTab settings={s} />)}
        </TabsContent>
        <TabsContent value="sessions" className="pt-2">
          <SessionsTab />
        </TabsContent>
        <TabsContent value="login-history" className="pt-2">
          <LoginHistoryTab />
        </TabsContent>
        <TabsContent value="ip-rules" className="pt-2">
          {withSettings((s) => <IpRulesTab settings={s} />)}
        </TabsContent>
        <TabsContent value="domains" className="pt-2">
          {withSettings((s) => <DomainsTab settings={s} />)}
        </TabsContent>
        <TabsContent value="sso" className="pt-2">
          {withSettings((s) => <SsoTab settings={s} />)}
        </TabsContent>
      </Tabs>
    </PageShell>
  );
}
