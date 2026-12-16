"use client";

import * as React from "react";
import { Skeleton, Tabs, TabsContent, TabsList, TabsTrigger } from "@wavenexa/ui-components";
import { ShieldCheck } from "lucide-react";
import { ErrorState, PageShell, lazySection } from "../../shared";
import { useSecuritySettings } from "../api";
import { OverviewTab } from "./overview-tab";
import { useTabParam } from "./use-tab-param";

const AuthenticationTab = lazySection(() => import("./authentication-tab").then((m) => m.AuthenticationTab));
const DomainsTab = lazySection(() => import("./domains-tab").then((m) => m.DomainsTab));
const IpRulesTab = lazySection(() => import("./ip-rules-tab").then((m) => m.IpRulesTab));
const LoginHistoryTab = lazySection(() => import("./login-history-tab").then((m) => m.LoginHistoryTab));
const SessionsTab = lazySection(() => import("./sessions-tab").then((m) => m.SessionsTab));
const SsoTab = lazySection(() => import("./sso-tab").then((m) => m.SsoTab));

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
  const [tab, setTab] = useTabParam(TABS, "overview", { ip: "ip-rules" });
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
