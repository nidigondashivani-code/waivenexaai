import { ApiError } from "@/services/api/client";
import { transient } from "@/services/api/recovery";
import { ErrorState } from "@/shared/views/components/states";
import { StaleNotice, RecoveryBoundary } from "@/shared/views/components/recovery";
import { ModelAccess } from "./model-access";
import { useDebouncedValue } from "@/shared/services/hooks/use-debounced-value";
import { SupportLauncher } from "@/features/support/SupportLauncher";
import { useQuery } from "@tanstack/react-query";
import { request, tokenStore } from "@/services/api/client";
import type { TicketListResponse } from "@/features/support/api";
import { PricingAdmin } from "@/layouts/dashboard/pricing-admin";
import { PlansAdmin } from "@/features/super-admin/views/components/plans-admin";
import { PaymentsAdmin } from "@/features/super-admin/views/components/payments-admin";
import { SettingsAdmin } from "@/features/super-admin/views/components/settings-admin";
import { AiUsageAdmin } from "@/features/super-admin/views/components/ai-usage-admin";
import * as React from "react";
import {
  Activity,
  BarChart3,
  Building2,
  Coins,
  CreditCard,
  DollarSign,
  Headphones,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeft,
  Mic,
  Plug,
  Receipt,
  ScrollText,
  Settings,
  Shield,
  Sliders,
  Users,
} from "lucide-react";
import { Badge, Button, Card, Input, Sheet, SheetContent, SheetDescription, SheetTitle, Skeleton, cn } from "@wavenexa/ui";
import { useRouter } from "@/shared/controllers/router";
import { Logo } from "@/components/branding/Logo";
import { formatDate, formatNumber } from "@/shared";
import {
  useAdminAuditLogs,
  useAdminCredits,
  useAdminDashboard,
  useAdminFeatures,
  useAdminMutations,
  useAdminOrganizationDetail,
  useAdminOrganizations,
  useAdminSubscriptions,
  useAdminUsers,
} from "@/features/super-admin/services/api";

const SupportInbox = React.lazy(() => import("@/features/support/SupportInbox"));

type NavKey =
  | "support"
  | "dashboard"
  | "organizations"
  | "users"
  | "subscriptions"
  | "plans"
  | "payments"
  | "credits"
  | "ai-usage"
  | "revenue"
  | "features"
  | "voice"
  | "integrations"
  | "logs"
  | "settings";

const MENU: { key: NavKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "organizations", label: "Organizations", icon: Building2 },
  { key: "users", label: "Users", icon: Users },
  { key: "subscriptions", label: "Subscriptions", icon: CreditCard },
  { key: "plans", label: "Plans & Pricing", icon: Sliders },
  { key: "payments", label: "Payments", icon: Receipt },
  { key: "credits", label: "Credit Management", icon: Coins },
  { key: "ai-usage", label: "AI Usage Analytics", icon: Activity },
  { key: "revenue", label: "Revenue Analytics", icon: DollarSign },
  { key: "features", label: "Feature Management", icon: Shield },
  { key: "voice", label: "Voice AI Management", icon: Mic },
  { key: "integrations", label: "Integrations", icon: Plug },
  { key: "logs", label: "System Logs", icon: ScrollText },
  { key: "support", label: "Support tickets", icon: Headphones },
  { key: "settings", label: "Settings", icon: Settings },
];

const formatInr = (paise: number) => `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;

export default function SuperAdminPage() {
  const [section, setSection] = React.useState<NavKey>("dashboard");
  const [search, setSearch] = React.useState("");
  const [selectedOrgId, setSelectedOrgId] = React.useState<string | null>(null);
  const [creditInput, setCreditInput] = React.useState("1000");
  const [collapsed, setCollapsed] = React.useState(false);
  const [navOpen, setNavOpen] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const selectSection = (next: NavKey) => {
    setSection(next);
    if (next !== "organizations") setSelectedOrgId(null);
    setNavOpen(false);
  };
  const router = useRouter();
  const [tabAuthorized] = React.useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    const ok = sessionStorage.getItem("gavox_sa_tab") === "1";
    const saToken = sessionStorage.getItem("gavox_sa_token");
    if (ok && saToken) {
      if (!tokenStore.get()) tokenStore.set(saToken);
      return true;
    }
    return false;
  });

  React.useEffect(() => {
    if (!tabAuthorized) {
      sessionStorage.removeItem("gavox_sa_tab");
      sessionStorage.removeItem("gavox_sa_token");
      tokenStore.set(null);
      router.replace("/admin/login");
    }
  }, [tabAuthorized, router]);

  const term = useDebouncedValue(search, 250);
  const dash = useAdminDashboard(tabAuthorized);
  const orgs = useAdminOrganizations(term, tabAuthorized && section === "organizations" && !selectedOrgId);
  const orgDetail = useAdminOrganizationDetail(selectedOrgId);
  const users = useAdminUsers(term, tabAuthorized && section === "users");
  const subs = useAdminSubscriptions(tabAuthorized && section === "subscriptions");
  const credits = useAdminCredits(tabAuthorized && section === "credits");
  const supportSummary = useQuery<TicketListResponse>({
    queryKey: ["platform", "support-tickets", "ALL", null],
    enabled: tabAuthorized,
    retry: false,
    refetchInterval: q => q.state.error ? false : 30000,
    queryFn: ({ signal }) => request<TicketListResponse>("/support/tickets", { signal }),
  });
  const openTickets = supportSummary.data?.counts?.open ?? 0;
  const features = useAdminFeatures(tabAuthorized && section === "features");
  const logs = useAdminAuditLogs(tabAuthorized && section === "logs");
  const m = useAdminMutations();

  const lists: Partial<Record<NavKey, { data?: unknown; error: unknown; isLoading: boolean; isFetching: boolean; isError: boolean; refetch: (options?: { cancelRefetch: boolean }) => unknown }>> = {
    organizations: selectedOrgId ? orgDetail : orgs, users, subscriptions: subs, credits, features, logs,
  };
  const activeList = lists[section];
  if (!tabAuthorized) {
    return null;
  }

  const listBlocked = activeList?.isError && (!activeList.data || !transient(activeList.error));
  if (dash.error && (!dash.data || !transient(dash.error))) {
    if (!(dash.error instanceof ApiError && dash.error.status === 403)) {
      return <ErrorState error={dash.error} onRetry={() => void dash.refetch({ cancelRefetch: false })} />;
    }
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-white p-6 text-center">
        <Shield className="size-12 text-primary" />
        <h1 className="mt-4 text-2xl font-bold text-slate-900">Super Admin Access Required</h1>
        <p className="mt-2 max-w-md text-sm text-slate-600">
          Only GAVOX AI platform owners with the SUPER_ADMIN role can access this panel.
        </p>
        <Button className="mt-6" onClick={() => router.push("/admin/login")}>
          Sign in as Super Admin
        </Button>
      </div>
    );
  }

  const sidebarContent = (
    <>
      <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-slate-200 px-5 pr-12 lg:pr-5">
        <div className="shrink-0">
          <Logo size="sm" showWordmark={false} />
        </div>
        <div className="min-w-0 transition-[opacity,transform] duration-200 ease-(--ease-standard) group-data-[collapsed=true]/platform:-translate-x-1 group-data-[collapsed=true]/platform:opacity-0 motion-reduce:transition-none">
          <p className="truncate text-sm font-bold leading-none text-slate-900">GAVOX AI</p>
          <p className="mt-0.5 truncate text-[11px] font-medium text-primary">Super Admin Panel</p>
        </div>
      </div>
      <nav aria-label="Super Admin navigation" className="flex-1 space-y-1 overflow-y-auto overscroll-contain p-3">
        {MENU.map((item) => {
          const Icon = item.icon;
          const active = section === item.key;
          return (
            <button
              key={item.key}
              title={item.label}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => selectSection(item.key)}
              className={cn(
                "nav-action relative flex min-h-10 w-full items-center gap-2.5 overflow-hidden whitespace-nowrap rounded-xl px-3 py-2 text-left text-sm font-medium before:bg-white transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
                active ? "bg-primary text-white shadow-xs" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
              )}
            >
              <Icon className="size-4 shrink-0" />
              <span className="flex-1 truncate transition-[opacity,transform] duration-200 ease-(--ease-standard) group-data-[collapsed=true]/platform:-translate-x-1 group-data-[collapsed=true]/platform:opacity-0 motion-reduce:transition-none">{item.label}</span>
              {item.key === "support" && openTickets > 0 && (
                <span
                  aria-label={`${openTickets} open support tickets`}
                  className={cn(
                    "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums transition-opacity duration-200 group-data-[collapsed=true]/platform:hidden motion-safe:animate-in motion-safe:zoom-in-75",
                    active ? "bg-white/25 text-white" : "bg-emerald-100 text-emerald-700",
                  )}
                >
                  {openTickets > 99 ? "99+" : openTickets}
                </span>
              )}
            </button>
          );
        })}
      </nav>
      <div className="shrink-0 border-t border-slate-200 p-3">
        <button
          type="button"
          onClick={() => {
            setNavOpen(false);
            sessionStorage.removeItem("gavox_sa_tab");
            sessionStorage.removeItem("gavox_sa_token");
            void request("/auth/logout", { method: "POST" }).catch(() => undefined);
            tokenStore.set(null);
            router.replace("/admin/login");
          }}
          className="nav-action relative flex min-h-10 w-full items-center gap-2.5 overflow-hidden whitespace-nowrap rounded-xl px-3 py-2 text-left text-sm font-medium before:bg-white text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
        >
          <LogOut className="size-4 shrink-0" />
          <span className="transition-[opacity,transform] duration-200 ease-(--ease-standard) group-data-[collapsed=true]/platform:-translate-x-1 group-data-[collapsed=true]/platform:opacity-0 motion-reduce:transition-none">Logout</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside data-collapsed={collapsed} className="group/platform sticky top-0 hidden h-dvh w-(--sidebar-width) shrink-0 flex-col overflow-hidden border-r border-slate-200 bg-white data-[collapsed=true]:w-(--sidebar-width-collapsed) motion-safe:transition-[width] duration-[240ms] ease-(--ease-standard) motion-reduce:transition-none lg:flex">
        {sidebarContent}
      </aside>

      <Sheet open={navOpen} onOpenChange={setNavOpen}>
        <SheetContent
          side="left"
          onCloseAutoFocus={(event) => {
            if (triggerRef.current) {
              event.preventDefault();
              triggerRef.current.focus({ preventScroll: true });
            }
          }}
          className="data-[state=open]:duration-[260ms] data-[state=closed]:duration-200 motion-reduce:animate-none w-[min(88vw,18rem)] gap-0 border-slate-200 bg-white p-0 text-slate-900"
        >
          <SheetTitle className="sr-only">Super Admin navigation</SheetTitle>
          <SheetDescription className="sr-only">Navigate between Super Admin sections</SheetDescription>
          <div className="flex h-full min-h-0 flex-col">{sidebarContent}</div>
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-(--header-height) items-center justify-between gap-x-4 gap-y-2 border-b border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              ref={triggerRef}
              type="button"
              aria-label="Open Super Admin navigation"
              aria-expanded={navOpen}
              onClick={() => setNavOpen(true)}
              className="group/trigger grid size-9 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-700 transition-[background-color,color,transform] duration-150 ease-(--ease-standard) hover:bg-slate-100 active:scale-95 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 motion-reduce:transition-none lg:hidden"
            >
              <Menu className="size-5 transition-transform duration-150 group-hover/trigger:scale-105 motion-reduce:transition-none" aria-hidden />
            </button>
            <button
              type="button"
              aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
              aria-expanded={!collapsed}
              onClick={() => setCollapsed(value => !value)}
              className="hidden size-9 shrink-0 place-items-center rounded-lg transition-[background-color,color,transform] duration-150 ease-(--ease-standard) hover:bg-slate-100 active:scale-95 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none lg:grid"
            >
              <PanelLeft className={cn("size-5 transition-transform duration-200 ease-(--ease-standard) motion-reduce:transition-none", collapsed && "rotate-180")} aria-hidden />
            </button>
            <h1 className="truncate text-base font-bold text-slate-900 sm:text-lg">{MENU.find((x) => x.key === section)?.label}</h1>
            <Badge variant="soft" className="hidden shrink-0 min-[420px]:inline-flex">Platform Owner</Badge>
          </div>
        </header>

        <main id="main" className="@container/workspace mx-auto w-full min-w-0 max-w-7xl flex-1 space-y-6 px-3 py-4 [overflow-wrap:anywhere] min-[375px]:px-4 sm:p-6 lg:p-8">
          {(section === "organizations" || section === "users") && (
            <div className="w-full sm:ml-auto sm:w-64">
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search…" aria-label={`Search ${section}`} />
            </div>
          )}
          {dash.error && <StaleNotice retry={() => dash.refetch({ cancelRefetch: false })} busy={dash.isFetching} />}
          {activeList?.isLoading && <Skeleton className="h-40" aria-label="Loading section" />}
          {activeList?.isError && !listBlocked && <StaleNotice busy={activeList.isFetching} retry={() => activeList.refetch({ cancelRefetch: false })} />}
          {listBlocked && activeList ? <ErrorState error={activeList.error} onRetry={() => void activeList.refetch({ cancelRefetch: false })} /> : (
          <RecoveryBoundary key={section}>
          <div className="space-y-6 motion-safe:animate-dashboard-enter">
          {section === "dashboard" && (
            <>
              {dash.isLoading || !dash.data ? (
                <div className="grid gap-4 @xl/workspace:grid-cols-2 @5xl/workspace:grid-cols-4">
                  {Array.from({ length: 8 }, (_, i) => (
                    <Skeleton key={i} className="h-28 rounded-2xl" />
                  ))}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:gap-4 xl:grid-cols-4">
                    <StatCard label="Total Organizations" value={formatNumber(dash.data.stats.totalOrganizations)} onClick={() => setSection("organizations")} />
                    <StatCard label="Active Organizations" value={formatNumber(dash.data.stats.activeOrganizations)} onClick={() => setSection("organizations")} />
                    <StatCard label="Total Users" value={formatNumber(dash.data.stats.totalUsers)} onClick={() => setSection("users")} />
                    <StatCard label="Active Subscriptions" value={formatNumber(dash.data.stats.activeSubscriptions)} onClick={() => setSection("subscriptions")} />
                    <StatCard label="Trial Users" value={formatNumber(dash.data.stats.trialUsers)} onClick={() => setSection("subscriptions")} />
                    <StatCard label="Monthly Revenue" value={formatInr(dash.data.stats.monthlyRevenue)} onClick={() => setSection("revenue")} />
                    <StatCard label="AI Credits Consumed" value={formatNumber(dash.data.stats.aiCreditsConsumed)} onClick={() => setSection("credits")} />
                    <StatCard label="AI Calls Processed" value={formatNumber(dash.data.stats.aiCallsProcessed)} onClick={() => setSection("voice")} />
                  </div>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    <Card
                      role="button"
                      tabIndex={0}
                      onClick={() => setSection("revenue")}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSection("revenue"); } }}
                      className="cursor-pointer bg-white p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <h2 className="flex items-center justify-between text-sm font-bold">
                        <span className="flex items-center gap-2"><BarChart3 className="size-4 text-primary" /> Revenue Overview</span>
                        <span className="text-xs font-medium text-primary">View →</span>
                      </h2>
                      <dl className="mt-4 space-y-2 text-sm">
                        <div className="flex justify-between"><dt className="text-slate-500">Daily Revenue</dt><dd className="font-semibold">{formatInr(dash.data.analytics.revenue.daily)}</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">Monthly Revenue</dt><dd className="font-semibold">{formatInr(dash.data.analytics.revenue.monthly)}</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">Yearly Revenue</dt><dd className="font-semibold">{formatInr(dash.data.analytics.revenue.yearly)}</dd></div>
                      </dl>
                    </Card>
                    <Card
                      role="button"
                      tabIndex={0}
                      onClick={() => setSection("subscriptions")}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSection("subscriptions"); } }}
                      className="cursor-pointer bg-white p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <h2 className="flex items-center justify-between text-sm font-bold">
                        <span>Subscription Growth</span>
                        <span className="text-xs font-medium text-primary">View →</span>
                      </h2>
                      <dl className="mt-4 space-y-2 text-sm">
                        {Object.entries(dash.data.analytics.subscriptionsByStatus).map(([k, v]) => (
                          <div key={k} className="flex justify-between"><dt className="text-slate-500">{k}</dt><dd className="font-semibold">{v}</dd></div>
                        ))}
                      </dl>
                    </Card>
                    <Card
                      role="button"
                      tabIndex={0}
                      onClick={() => setSection("voice")}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSection("voice"); } }}
                      className="cursor-pointer bg-white p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:col-span-2 xl:col-span-1"
                    >
                      <h2 className="flex items-center justify-between text-sm font-bold">
                        <span>Voice AI &amp; Usage</span>
                        <span className="text-xs font-medium text-primary">View →</span>
                      </h2>
                      <dl className="mt-4 space-y-2 text-sm">
                        <div className="flex justify-between"><dt className="text-slate-500">Total Voice Agents</dt><dd className="font-semibold">{dash.data.analytics.voice.totalAgents}</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">Active Agents</dt><dd className="font-semibold">{dash.data.analytics.voice.activeAgents}</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">Voice Minutes</dt><dd className="font-semibold">{dash.data.analytics.voice.totalMinutes}</dd></div>
                      </dl>
                    </Card>
                  </div>
                </>
              )}
            </>
          )}

          {section === "dashboard" && <ModelAccess />}
          {section === "organizations" && selectedOrgId && <ModelAccess key={selectedOrgId} organizationId={selectedOrgId} />}
          {section === "organizations" && !selectedOrgId && (
            <div className="space-y-3">
              <div className="grid gap-3 md:hidden">
                {(orgs.data?.items ?? []).map((o) => (
                  <Card key={o.id} className="min-w-0 gap-3 bg-white p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <button type="button" className="text-left text-sm font-bold text-primary hover:underline [overflow-wrap:anywhere]" onClick={() => setSelectedOrgId(o.id)}>
                          {o.name}
                        </button>
                        <p className="mt-0.5 text-xs text-slate-600">{o.ownerName}</p>
                        <p className="text-xs text-slate-500 [overflow-wrap:anywhere]">{o.ownerEmail}</p>
                      </div>
                      <Badge variant={o.status === "ACTIVE" ? "success" : "destructive"} className="shrink-0">{o.status}</Badge>
                    </div>
                    <dl className="grid grid-cols-2 gap-2 text-xs">
                      <div><dt className="text-slate-500">Plan</dt><dd className="font-semibold">{o.plan}</dd></div>
                      <div><dt className="text-slate-500">Subscription</dt><dd><Badge variant="soft" size="sm">{o.subscriptionStatus}</Badge></dd></div>
                      <div><dt className="text-slate-500">Credits (Rem / Used)</dt><dd className="font-semibold tabular-nums">{formatNumber(o.remainingCredits)} / {formatNumber(o.usedCredits)}</dd></div>
                      <div><dt className="text-slate-500">Users / Agents</dt><dd className="font-semibold tabular-nums">{o.totalUsers} / {o.aiAgents}</dd></div>
                    </dl>
                    <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                      <Button size="sm" variant="outline" onClick={() => setSelectedOrgId(o.id)}>
                        View
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => m.setOrgStatus.mutate({ id: o.id, status: o.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" })}
                      >
                        {o.status === "ACTIVE" ? "Suspend" : "Activate"}
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
              <Card className="hidden overflow-x-auto overscroll-x-contain bg-white p-4 md:block">
                <table className="w-full min-w-[56rem] text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Organization</th>
                    <th className="py-2 pr-4">Owner</th>
                    <th className="py-2 pr-4">Owner Email</th>
                    <th className="py-2 pr-4">Plan</th>
                    <th className="py-2 pr-4">Sub Status</th>
                    <th className="py-2 pr-4">Credits (Rem / Used)</th>
                    <th className="py-2 pr-4">Users</th>
                    <th className="py-2 pr-4">Agents</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Created</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(orgs.data?.items ?? []).map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-4 font-semibold">
                        <button type="button" className="text-primary hover:underline" onClick={() => setSelectedOrgId(o.id)}>
                          {o.name}
                        </button>
                      </td>
                      <td className="py-2.5 pr-4">{o.ownerName}</td>
                      <td className="py-2.5 pr-4 text-slate-500">{o.ownerEmail}</td>
                      <td className="py-2.5 pr-4">{o.plan}</td>
                      <td className="py-2.5 pr-4"><Badge variant="soft">{o.subscriptionStatus}</Badge></td>
                      <td className="py-2.5 pr-4 tabular-nums">{formatNumber(o.remainingCredits)} / {formatNumber(o.usedCredits)}</td>
                      <td className="py-2.5 pr-4 tabular-nums">{o.totalUsers}</td>
                      <td className="py-2.5 pr-4 tabular-nums">{o.aiAgents}</td>
                      <td className="py-2.5 pr-4"><Badge variant={o.status === "ACTIVE" ? "success" : "destructive"}>{o.status}</Badge></td>
                      <td className="py-2.5 pr-4 text-slate-500">{formatDate(o.createdAt)}</td>
                      <td className="flex gap-2 py-2.5">
                        <Button size="sm" variant="outline" onClick={() => setSelectedOrgId(o.id)}>
                          View
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => m.setOrgStatus.mutate({ id: o.id, status: o.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" })}
                        >
                          {o.status === "ACTIVE" ? "Suspend" : "Activate"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            </div>
          )}

          {section === "organizations" && selectedOrgId && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Button variant="outline" size="sm" onClick={() => setSelectedOrgId(null)}>
                  ← Back to Organizations
                </Button>
              </div>
              {orgDetail.isError && !orgDetail.data ? null : orgDetail.isLoading || !orgDetail.data ? (
                <Skeleton className="h-64 rounded-2xl" />
              ) : (
                <div className="space-y-4">
                  <div className="grid gap-4 lg:grid-cols-2">
                    <Card className="bg-white p-5">
                      <h2 className="text-base font-bold">Organization Information</h2>
                      <dl className="mt-3 space-y-2 text-sm">
                        <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">Name</dt><dd className="min-w-0 text-right font-semibold [overflow-wrap:anywhere]">{orgDetail.data.organization.name}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">ID</dt><dd className="min-w-0 break-all text-right font-mono text-xs">{orgDetail.data.organization.id}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">Status</dt><dd><Badge>{orgDetail.data.organization.status}</Badge></dd></div>
                        <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">Created</dt><dd className="text-right">{formatDate(orgDetail.data.organization.createdAt)}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">AI Agents / Leads</dt><dd className="text-right">{orgDetail.data.agentsCreated} agents · {orgDetail.data.leadsGenerated} leads</dd></div>
                      </dl>
                    </Card>
                    <Card className="bg-white p-5">
                      <h2 className="text-base font-bold">Owner Details</h2>
                      <dl className="mt-3 space-y-2 text-sm">
                        <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">Name</dt><dd className="min-w-0 text-right font-semibold [overflow-wrap:anywhere]">{orgDetail.data.owner?.name ?? "—"}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">Email</dt><dd className="min-w-0 break-all text-right">{orgDetail.data.owner?.email ?? "—"}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">Phone</dt><dd className="text-right">{orgDetail.data.owner?.phone ?? "—"}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">Registered</dt><dd className="text-right">{orgDetail.data.owner?.createdAt ? formatDate(orgDetail.data.owner.createdAt) : "—"}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">Last Login</dt><dd className="text-right">{orgDetail.data.owner?.lastLoginAt ? formatDate(orgDetail.data.owner.lastLoginAt) : "—"}</dd></div>
                      </dl>
                    </Card>
                  </div>

                  <div className="grid gap-4 lg:grid-cols-2">
                    <Card className="bg-white p-5">
                      <h2 className="text-base font-bold">Subscription Details</h2>
                      <dl className="mt-3 space-y-2 text-sm">
                        <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">Current Plan</dt><dd className="text-right font-semibold">{orgDetail.data.subscription?.planName ?? "Free Trial"}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">Status</dt><dd><Badge>{orgDetail.data.subscription?.status ?? "TRIALING"}</Badge></dd></div>
                        <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">Next Billing / Expiry</dt><dd className="text-right">{orgDetail.data.subscription?.nextBillingDate ? formatDate(orgDetail.data.subscription.nextBillingDate) : "—"}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">Stripe Customer ID</dt><dd className="min-w-0 break-all text-right font-mono text-xs">{orgDetail.data.subscription?.stripeCustomerId ?? "—"}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">Stripe Subscription ID</dt><dd className="min-w-0 break-all text-right font-mono text-xs">{orgDetail.data.subscription?.stripeSubscriptionId ?? "—"}</dd></div>
                      </dl>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {["free", "starter", "professional", "business", "enterprise"].map((pk) => (
                          <Button
                            key={pk}
                            size="sm"
                            variant={orgDetail.data?.subscription?.planKey === pk ? "primary" : "outline"}
                            onClick={() => m.changeOrgPlan.mutate({ id: selectedOrgId, planKey: pk })}
                          >
                            {pk}
                          </Button>
                        ))}
                      </div>
                    </Card>

                    <Card className="bg-white p-5">
                      <h2 className="text-base font-bold">Credit &amp; AI Usage</h2>
                      <dl className="mt-3 space-y-2 text-sm">
                        <div className="flex justify-between"><dt className="text-slate-500">Total Credits</dt><dd className="font-semibold tabular-nums">{formatNumber(orgDetail.data.credits?.totalCredits ?? 0)}</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">Used Credits</dt><dd className="tabular-nums">{formatNumber(orgDetail.data.credits?.usedCredits ?? 0)}</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">Remaining Credits</dt><dd className="font-semibold text-primary tabular-nums">{formatNumber(orgDetail.data.credits?.remainingCredits ?? 0)}</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">AI Calls / Voice Minutes</dt><dd>{orgDetail.data.aiUsage.calls} calls · {orgDetail.data.aiUsage.voiceMinutes} min</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">Daily / Weekly / Monthly</dt><dd>{orgDetail.data.aiUsage.daily} / {orgDetail.data.aiUsage.weekly} / {orgDetail.data.aiUsage.monthly}</dd></div>
                      </dl>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <Input value={creditInput} onChange={(e) => setCreditInput(e.target.value)} className="min-w-0 flex-1 sm:w-28 sm:flex-none" aria-label="Credits to add" />
                        <Button size="sm" onClick={() => m.addCredits.mutate({ organizationId: selectedOrgId, amount: Number(creditInput) || 1000, reason: "Super Admin adjustment" })}>
                          Add Credits
                        </Button>
                      </div>
                    </Card>
                  </div>

                  <Card className="overflow-x-auto overscroll-x-contain bg-white p-4">
                    <h2 className="mb-3 text-base font-bold">Employees / Users</h2>
                    <table className="w-full min-w-[34rem] text-left text-sm">
                      <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                        <tr><th className="py-2 pr-4">Name</th><th className="py-2 pr-4">Email</th><th className="py-2 pr-4">Role</th><th className="py-2 pr-4">Status</th><th className="py-2">Actions</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {orgDetail.data.employees.map((emp) => (
                          <tr key={emp.id}>
                            <td className="py-2 pr-4 font-semibold">{emp.name ?? "—"}</td>
                            <td className="py-2 pr-4 text-slate-500">{emp.email}</td>
                            <td className="py-2 pr-4"><Badge variant="soft">{emp.role}</Badge></td>
                            <td className="py-2 pr-4"><Badge variant={emp.status === "ACTIVE" ? "success" : "destructive"}>{emp.status}</Badge></td>
                            <td className="py-2">
                              <Button size="sm" variant="outline" onClick={() => m.setUserStatus.mutate({ id: emp.id, status: emp.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" })}>
                                {emp.status === "ACTIVE" ? "Block" : "Activate"}
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Card>
                </div>
              )}
            </div>
          )}

          {section === "users" && (
            <div className="space-y-3">
              <div className="grid gap-3 md:hidden">
                {(users.data?.items ?? []).map((u) => (
                  <Card key={u.id} className="min-w-0 gap-2.5 bg-white p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold [overflow-wrap:anywhere]">{u.name ?? "—"}</p>
                        <p className="text-xs text-slate-500 [overflow-wrap:anywhere]">{u.email}</p>
                      </div>
                      <Badge variant={u.status === "ACTIVE" ? "success" : "destructive"} className="shrink-0">{u.status}</Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <Badge variant="soft" size="sm">{u.role}</Badge>
                      <span className="[overflow-wrap:anywhere]">{u.organization}</span>
                    </div>
                    <div className="pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => m.setUserStatus.mutate({ id: u.id, status: u.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" })}
                      >
                        {u.status === "ACTIVE" ? "Block" : "Activate"}
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
              <Card className="hidden overflow-x-auto overscroll-x-contain bg-white p-4 md:block">
                <table className="w-full min-w-[40rem] text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Name</th>
                    <th className="py-2 pr-4">Email</th>
                    <th className="py-2 pr-4">Role</th>
                    <th className="py-2 pr-4">Organization</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(users.data?.items ?? []).map((u) => (
                    <tr key={u.id}>
                      <td className="py-2.5 pr-4 font-semibold">{u.name ?? "—"}</td>
                      <td className="py-2.5 pr-4 text-slate-500">{u.email}</td>
                      <td className="py-2.5 pr-4"><Badge variant="soft">{u.role}</Badge></td>
                      <td className="py-2.5 pr-4">{u.organization}</td>
                      <td className="py-2.5 pr-4"><Badge variant={u.status === "ACTIVE" ? "success" : "destructive"}>{u.status}</Badge></td>
                      <td className="py-2.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => m.setUserStatus.mutate({ id: u.id, status: u.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" })}
                        >
                          {u.status === "ACTIVE" ? "Block" : "Activate"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            </div>
          )}

          {section === "subscriptions" && (
            <Card className="overflow-x-auto overscroll-x-contain bg-white p-4">
              <table className="w-full min-w-[48rem] text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Organization</th>
                    <th className="py-2 pr-4">Plan</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Start</th>
                    <th className="py-2 pr-4">Renewal</th>
                    <th className="py-2 pr-4">Stripe Customer</th>
                    <th className="py-2">Stripe Subscription</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(subs.data?.items ?? []).map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 pr-4 font-semibold">{s.organizationName}</td>
                      <td className="py-2.5 pr-4">{s.planName}</td>
                      <td className="py-2.5 pr-4"><Badge>{s.status}</Badge></td>
                      <td className="py-2.5 pr-4 text-slate-500">{formatDate(s.startDate)}</td>
                      <td className="py-2.5 pr-4 text-slate-500">{formatDate(s.renewalDate)}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs">{s.stripeCustomerId ?? "—"}</td>
                      <td className="py-2.5 font-mono text-xs">{s.stripeSubscriptionId ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          {section === "plans" && (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <div className="col-span-full"><PricingAdmin /></div>
              <div className="col-span-full"><PlansAdmin /></div>
            </div>
          )}

          {section === "payments" && <PaymentsAdmin />}

          {section === "credits" && (
            <div className="space-y-4">
              {credits.data && (
                <div className="grid gap-4 sm:grid-cols-3">
                  <StatCard label="Total Credits Generated" value={formatNumber(credits.data.summary.totalGenerated)} />
                  <StatCard label="Credits Used" value={formatNumber(credits.data.summary.totalUsed)} />
                  <StatCard label="Credits Remaining" value={formatNumber(credits.data.summary.totalRemaining)} />
                </div>
              )}
              <Card className="overflow-x-auto overscroll-x-contain bg-white p-4">
                <table className="w-full min-w-[36rem] text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Organization</th>
                      <th className="py-2 pr-4">Feature</th>
                      <th className="py-2 pr-4">Credits</th>
                      <th className="py-2 pr-4">User</th>
                      <th className="py-2">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(credits.data?.transactions.items ?? []).map((t) => (
                      <tr key={t.id}>
                        <td className="py-2.5 pr-4 font-semibold">{t.organizationName}</td>
                        <td className="py-2.5 pr-4">{t.feature}</td>
                        <td className="py-2.5 pr-4 tabular-nums">{formatNumber(t.creditsUsed)}</td>
                        <td className="py-2.5 pr-4 text-slate-500">{t.user}</td>
                        <td className="py-2.5 text-slate-500">{formatDate(t.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            </div>
          )}

          {section === "features" && (
            <Card className="divide-y divide-slate-100 bg-white p-4">
              {(features.data?.features ?? []).map((f) => (
                <div key={f.key} className="flex flex-wrap items-center justify-between gap-4 py-3">
                  <div>
                    <p className="font-semibold">{f.name}</p>
                    <p className="text-xs text-slate-500">Plans: {f.availablePlans.join(", ") || "All"}</p>
                  </div>
                  <Button
                    size="sm"
                    variant={f.enabled ? "primary" : "outline"}
                    onClick={() =>
                      m.updateFeature.mutate({
                        key: f.key,
                        body: { name: f.name, description: f.description, enabled: !f.enabled, availablePlans: f.availablePlans, usageLimit: f.usageLimit },
                      })
                    }
                  >
                    {f.enabled ? "Enabled" : "Disabled"}
                  </Button>
                </div>
              ))}
            </Card>
          )}

          {section === "ai-usage" && dash.data && <AiUsageAdmin stats={dash.data.stats} analytics={dash.data.analytics} />}

          {section === "revenue" && dash.data && (
            <div className="grid gap-5">
              <div className="grid gap-4 @xl/workspace:grid-cols-2 @4xl/workspace:grid-cols-4">
                <StatCard label="Revenue Today" value={formatInr(dash.data.analytics.revenue.daily)} />
                <StatCard label="Revenue (last 30 days)" value={formatInr(dash.data.analytics.revenue.monthly)} />
                <StatCard label="Revenue (last 12 months)" value={formatInr(dash.data.analytics.revenue.yearly)} />
                <StatCard label="Total Revenue" value={dash.data.analytics.revenue.total === undefined ? "—" : formatInr(dash.data.analytics.revenue.total)} />
                <StatCard label="Active Subscriptions" value={formatNumber(dash.data.stats.activeSubscriptions)} onClick={() => setSection("subscriptions")} />
                <StatCard label="Trial Organizations" value={formatNumber(dash.data.stats.trialUsers)} onClick={() => setSection("subscriptions")} />
                <StatCard label="Failed Payments" value={formatNumber(dash.data.analytics.failedPayments)} onClick={() => setSection("payments")} />
                <StatCard label="Total Organizations" value={formatNumber(dash.data.stats.totalOrganizations)} onClick={() => setSection("organizations")} />
              </div>
              <div className="grid gap-4 @xl/workspace:grid-cols-2 @4xl/workspace:grid-cols-4">
                <StatCard label="Total Voices" value={dash.data.analytics.voice.totalVoices === undefined ? "—" : formatNumber(dash.data.analytics.voice.totalVoices)} onClick={() => setSection("voice")} />
                <StatCard label="Total Voice Agents" value={formatNumber(dash.data.analytics.voice.totalAgents)} onClick={() => setSection("voice")} />
                <StatCard label="AI Calls" value={formatNumber(dash.data.analytics.voice.totalCalls)} onClick={() => setSection("ai-usage")} />
                <StatCard label="Voice Minutes" value={formatNumber(dash.data.analytics.voice.totalMinutes)} onClick={() => setSection("ai-usage")} />
              </div>
            </div>
          )}

          {section === "voice" && dash.data && (
            <div className="grid gap-4 @xl/workspace:grid-cols-2 @4xl/workspace:grid-cols-3">
              <StatCard label="Total Voices" value={dash.data.analytics.voice.totalVoices === undefined ? "—" : formatNumber(dash.data.analytics.voice.totalVoices)} />
              <StatCard label="Cloned Voices" value={dash.data.analytics.voice.voiceClones === undefined ? "—" : formatNumber(dash.data.analytics.voice.voiceClones)} />
              <StatCard label="Total Voice Agents" value={formatNumber(dash.data.analytics.voice.totalAgents)} />
              <StatCard label="Active Voice Agents" value={formatNumber(dash.data.analytics.voice.activeAgents)} />
              <StatCard label="AI Calls" value={formatNumber(dash.data.analytics.voice.totalCalls)} />
              <StatCard label="Voice Minutes" value={formatNumber(dash.data.analytics.voice.totalMinutes)} />
            </div>
          )}

          {section === "integrations" && dash.data && (
            <div className="grid gap-4 @xl/workspace:grid-cols-2 @4xl/workspace:grid-cols-3">
              <StatCard label="Total Voice Agents" value={formatNumber(dash.data.analytics.voice.totalAgents)} />
              <StatCard label="Active Voice Agents" value={formatNumber(dash.data.analytics.voice.activeAgents)} />
              <StatCard label="Voice Minutes" value={formatNumber(dash.data.analytics.voice.totalMinutes)} />
              <StatCard label="Monthly Revenue" value={formatInr(dash.data.analytics.revenue.monthly)} />
              <StatCard label="Failed Payments" value={formatNumber(dash.data.analytics.failedPayments)} />
              <StatCard label="AI Requests Processed" value={formatNumber(dash.data.stats.aiRequestsProcessed)} />
            </div>
          )}

          {section === "logs" && (
            <Card className="overflow-x-auto overscroll-x-contain bg-white p-4">
              <table className="w-full min-w-[36rem] text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Action</th>
                    <th className="py-2 pr-4">Module</th>
                    <th className="py-2 pr-4">Resource</th>
                    <th className="py-2 pr-4">IP</th>
                    <th className="py-2">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(logs.data?.items ?? []).map((l) => (
                    <tr key={l.id}>
                      <td className="py-2.5 pr-4 font-semibold">{l.action}</td>
                      <td className="py-2.5 pr-4">{l.module}</td>
                      <td className="py-2.5 pr-4 text-slate-500">{l.resourceType}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs">{l.ipAddress ?? "—"}</td>
                      <td className="py-2.5 text-slate-500">{formatDate(l.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          {section === "support" && <React.Suspense fallback={<Skeleton className="h-40" />}><SupportInbox /></React.Suspense>}
          {section === "settings" && <SettingsAdmin />}
          </div>
          </RecoveryBoundary>
          )}
        </main>
        <SupportLauncher scope="platform" />
      </div>
    </div>
  );
}

function StatCard({ label, value, onClick }: { label: string; value: string; onClick?: () => void }) {
  return (
    <Card
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={onClick ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } } : undefined}
      className={cn(
        "min-w-0 bg-white p-4 sm:p-5",
        onClick && "cursor-pointer transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        {onClick && <span className="text-xs font-medium text-primary">→</span>}
      </div>
      <p className="mt-1.5 text-xl font-extrabold tracking-tight text-slate-900 tabular-nums [overflow-wrap:anywhere] sm:text-2xl">{value}</p>
    </Card>
  );
}
