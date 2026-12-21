import { PricingAdmin } from "@/layouts/dashboard/pricing-admin";
import * as React from "react";
import {
  Activity,
  BarChart3,
  Building2,
  Coins,
  CreditCard,
  DollarSign,
  LayoutDashboard,
  LogOut,
  Mic,
  Plug,
  ScrollText,
  Settings,
  Shield,
  Sliders,
  Users,
} from "lucide-react";
import { Badge, Button, Card, Input, Skeleton, cn } from "@wavenexa/ui";
import { useRouter } from "@/shared/controllers/router";
import { formatDate, formatNumber } from "@/shared";
import {
  useAdminAuditLogs,
  useAdminCredits,
  useAdminDashboard,
  useAdminFeatures,
  useAdminMutations,
  useAdminOrganizationDetail,
  useAdminOrganizations,
  useAdminPlans,
  useAdminSettings,
  useAdminSubscriptions,
  useAdminUsers,
} from "@/features/super-admin/services/api";

type NavKey =
  | "dashboard"
  | "organizations"
  | "users"
  | "subscriptions"
  | "plans"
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
  { key: "credits", label: "Credit Management", icon: Coins },
  { key: "ai-usage", label: "AI Usage Analytics", icon: Activity },
  { key: "revenue", label: "Revenue Analytics", icon: DollarSign },
  { key: "features", label: "Feature Management", icon: Shield },
  { key: "voice", label: "Voice AI Management", icon: Mic },
  { key: "integrations", label: "Integrations", icon: Plug },
  { key: "logs", label: "System Logs", icon: ScrollText },
  { key: "settings", label: "Settings", icon: Settings },
];

const formatInr = (paise: number) => `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;

export default function SuperAdminPage() {
  const [section, setSection] = React.useState<NavKey>("dashboard");
  const [search, setSearch] = React.useState("");
  const [selectedOrgId, setSelectedOrgId] = React.useState<string | null>(null);
  const [creditInput, setCreditInput] = React.useState("1000");
  const router = useRouter();
  const dash = useAdminDashboard();
  const orgs = useAdminOrganizations(search);
  const orgDetail = useAdminOrganizationDetail(selectedOrgId);
  const users = useAdminUsers(search);
  const subs = useAdminSubscriptions();
  const plans = useAdminPlans();
  const credits = useAdminCredits();
  const features = useAdminFeatures();
  const logs = useAdminAuditLogs();
  const settings = useAdminSettings();
  const m = useAdminMutations();

  if (dash.error) {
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

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-5">
          <div className="grid size-8 place-items-center rounded-lg bg-primary text-white">
            <Shield className="size-4" />
          </div>
          <div>
            <p className="text-sm font-bold leading-none text-slate-900">GAVOX AI</p>
            <p className="mt-0.5 text-[11px] font-medium text-primary">Super Admin Panel</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {MENU.map((item) => {
            const Icon = item.icon;
            const active = section === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setSection(item.key)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors",
                  active ? "bg-primary text-white shadow-xs" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                )}
              >
                <Icon className="size-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>
        <div className="border-t border-slate-200 p-3">
          <button
            type="button"
            onClick={() => router.push("/admin/login")}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            <LogOut className="size-4" />
            Logout
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-6">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-bold text-slate-900">{MENU.find((x) => x.key === section)?.label}</h1>
            <Badge variant="soft">Platform Owner</Badge>
          </div>
          {(section === "organizations" || section === "users") && (
            <div className="w-64">
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search…" />
            </div>
          )}
        </header>

        <main className="flex-1 space-y-6 p-6">
          {section === "dashboard" && (
            <>
              {dash.isLoading || !dash.data ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {Array.from({ length: 8 }, (_, i) => (
                    <Skeleton key={i} className="h-28 rounded-2xl" />
                  ))}
                </div>
              ) : (
                <>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <StatCard label="Total Organizations" value={formatNumber(dash.data.stats.totalOrganizations)} />
                    <StatCard label="Active Organizations" value={formatNumber(dash.data.stats.activeOrganizations)} />
                    <StatCard label="Total Users" value={formatNumber(dash.data.stats.totalUsers)} />
                    <StatCard label="Active Subscriptions" value={formatNumber(dash.data.stats.activeSubscriptions)} />
                    <StatCard label="Trial Users" value={formatNumber(dash.data.stats.trialUsers)} />
                    <StatCard label="Monthly Revenue" value={formatInr(dash.data.stats.monthlyRevenue)} />
                    <StatCard label="AI Credits Consumed" value={formatNumber(dash.data.stats.aiCreditsConsumed)} />
                    <StatCard label="AI Calls Processed" value={formatNumber(dash.data.stats.aiCallsProcessed)} />
                  </div>
                  <div className="grid gap-4 lg:grid-cols-3">
                    <Card className="bg-white p-5">
                      <h2 className="flex items-center gap-2 text-sm font-bold"><BarChart3 className="size-4 text-primary" /> Revenue Overview</h2>
                      <dl className="mt-4 space-y-2 text-sm">
                        <div className="flex justify-between"><dt className="text-slate-500">Daily Revenue</dt><dd className="font-semibold">{formatInr(dash.data.analytics.revenue.daily)}</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">Monthly Revenue</dt><dd className="font-semibold">{formatInr(dash.data.analytics.revenue.monthly)}</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">Yearly Revenue</dt><dd className="font-semibold">{formatInr(dash.data.analytics.revenue.yearly)}</dd></div>
                      </dl>
                    </Card>
                    <Card className="bg-white p-5">
                      <h2 className="text-sm font-bold">Subscription Growth</h2>
                      <dl className="mt-4 space-y-2 text-sm">
                        {Object.entries(dash.data.analytics.subscriptionsByStatus).map(([k, v]) => (
                          <div key={k} className="flex justify-between"><dt className="text-slate-500">{k}</dt><dd className="font-semibold">{v}</dd></div>
                        ))}
                      </dl>
                    </Card>
                    <Card className="bg-white p-5">
                      <h2 className="text-sm font-bold">Voice AI &amp; Usage</h2>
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

          {section === "organizations" && !selectedOrgId && (
            <Card className="overflow-x-auto bg-white p-4">
              <table className="w-full text-left text-sm">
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
          )}

          {section === "organizations" && selectedOrgId && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Button variant="outline" size="sm" onClick={() => setSelectedOrgId(null)}>
                  ← Back to Organizations
                </Button>
              </div>
              {orgDetail.isLoading || !orgDetail.data ? (
                <Skeleton className="h-64 rounded-2xl" />
              ) : (
                <div className="space-y-4">
                  <div className="grid gap-4 lg:grid-cols-2">
                    <Card className="bg-white p-5">
                      <h2 className="text-base font-bold">Organization Information</h2>
                      <dl className="mt-3 space-y-2 text-sm">
                        <div className="flex justify-between"><dt className="text-slate-500">Name</dt><dd className="font-semibold">{orgDetail.data.organization.name}</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">ID</dt><dd className="font-mono text-xs">{orgDetail.data.organization.id}</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">Status</dt><dd><Badge>{orgDetail.data.organization.status}</Badge></dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">Created</dt><dd>{formatDate(orgDetail.data.organization.createdAt)}</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">AI Agents / Leads</dt><dd>{orgDetail.data.agentsCreated} agents · {orgDetail.data.leadsGenerated} leads</dd></div>
                      </dl>
                    </Card>
                    <Card className="bg-white p-5">
                      <h2 className="text-base font-bold">Owner Details</h2>
                      <dl className="mt-3 space-y-2 text-sm">
                        <div className="flex justify-between"><dt className="text-slate-500">Name</dt><dd className="font-semibold">{orgDetail.data.owner?.name ?? "—"}</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">Email</dt><dd>{orgDetail.data.owner?.email ?? "—"}</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">Phone</dt><dd>{orgDetail.data.owner?.phone ?? "—"}</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">Registered</dt><dd>{orgDetail.data.owner?.createdAt ? formatDate(orgDetail.data.owner.createdAt) : "—"}</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">Last Login</dt><dd>{orgDetail.data.owner?.lastLoginAt ? formatDate(orgDetail.data.owner.lastLoginAt) : "—"}</dd></div>
                      </dl>
                    </Card>
                  </div>

                  <div className="grid gap-4 lg:grid-cols-2">
                    <Card className="bg-white p-5">
                      <h2 className="text-base font-bold">Subscription Details</h2>
                      <dl className="mt-3 space-y-2 text-sm">
                        <div className="flex justify-between"><dt className="text-slate-500">Current Plan</dt><dd className="font-semibold">{orgDetail.data.subscription?.planName ?? "Free Trial"}</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">Status</dt><dd><Badge>{orgDetail.data.subscription?.status ?? "TRIALING"}</Badge></dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">Next Billing / Expiry</dt><dd>{orgDetail.data.subscription?.nextBillingDate ? formatDate(orgDetail.data.subscription.nextBillingDate) : "—"}</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">Stripe Customer ID</dt><dd className="font-mono text-xs">{orgDetail.data.subscription?.stripeCustomerId ?? "—"}</dd></div>
                        <div className="flex justify-between"><dt className="text-slate-500">Stripe Subscription ID</dt><dd className="font-mono text-xs">{orgDetail.data.subscription?.stripeSubscriptionId ?? "—"}</dd></div>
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
                      <div className="mt-4 flex gap-2">
                        <Input value={creditInput} onChange={(e) => setCreditInput(e.target.value)} className="w-28" />
                        <Button size="sm" onClick={() => m.addCredits.mutate({ organizationId: selectedOrgId, amount: Number(creditInput) || 1000, reason: "Super Admin adjustment" })}>
                          Add Credits
                        </Button>
                      </div>
                    </Card>
                  </div>

                  <Card className="overflow-x-auto bg-white p-4">
                    <h2 className="mb-3 text-base font-bold">Employees / Users</h2>
                    <table className="w-full text-left text-sm">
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
            <Card className="overflow-x-auto bg-white p-4">
              <table className="w-full text-left text-sm">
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
          )}

          {section === "subscriptions" && (
            <Card className="overflow-x-auto bg-white p-4">
              <table className="w-full text-left text-sm">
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
              {(plans.data?.plans ?? []).map((p) => (
                <Card key={String(p.key)} className="bg-white p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold">{String(p.name)}</h3>
                    <Badge variant="soft">{String(p.key)}</Badge>
                  </div>
                  <p className="mt-2 text-2xl font-extrabold">{p.customPricing ? "Custom" : formatInr(Number(p.price ?? 0))}</p>
                  <p className="mt-1 text-sm text-slate-500">{formatNumber(Number(p.monthlyCredits ?? 0))} AI Credits / month</p>
                </Card>
              ))}
            </div>
          )}

          {section === "credits" && (
            <div className="space-y-4">
              {credits.data && (
                <div className="grid gap-4 sm:grid-cols-3">
                  <StatCard label="Total Credits Generated" value={formatNumber(credits.data.summary.totalGenerated)} />
                  <StatCard label="Credits Used" value={formatNumber(credits.data.summary.totalUsed)} />
                  <StatCard label="Credits Remaining" value={formatNumber(credits.data.summary.totalRemaining)} />
                </div>
              )}
              <Card className="overflow-x-auto bg-white p-4">
                <table className="w-full text-left text-sm">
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

          {(section === "ai-usage" || section === "voice" || section === "revenue" || section === "integrations") && dash.data && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <StatCard label="Total Voice Agents" value={formatNumber(dash.data.analytics.voice.totalAgents)} />
              <StatCard label="Active Voice Agents" value={formatNumber(dash.data.analytics.voice.activeAgents)} />
              <StatCard label="Voice Minutes" value={formatNumber(dash.data.analytics.voice.totalMinutes)} />
              <StatCard label="Monthly Revenue" value={formatInr(dash.data.analytics.revenue.monthly)} />
              <StatCard label="Failed Payments" value={formatNumber(dash.data.analytics.failedPayments)} />
              <StatCard label="AI Requests Processed" value={formatNumber(dash.data.stats.aiRequestsProcessed)} />
            </div>
          )}

          {section === "logs" && (
            <Card className="overflow-x-auto bg-white p-4">
              <table className="w-full text-left text-sm">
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

          {section === "settings" && (
            <Card className="bg-white p-5">
              <h2 className="text-base font-bold">Platform Settings</h2>
              <pre className="mt-3 overflow-x-auto rounded-xl bg-slate-100 p-4 text-xs">
                {JSON.stringify(settings.data?.settings ?? {}, null, 2)}
              </pre>
            </Card>
          )}
        </main>
      </div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <Card className="bg-white p-5">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">{value}</p>
    </Card>
  );
}
