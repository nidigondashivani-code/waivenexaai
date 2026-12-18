import { branding } from "@/config/branding";
import * as React from "react";
import { useRouter, useSearchParams, Link, dynamic } from "@/shared/controllers/router";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Avatar, Badge, Button, Card, PageHeader, Skeleton, Stagger, cn } from "@wavenexa/ui";
import {
  AudioLines,
  Building2,
  CreditCard,
  MessageCircle,
  Sparkles,
  HardDrive,
  Layers,
  Network,
  PartyPopper,
  Plug,
  RefreshCw,
  ShieldCheck,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { routes } from "@/config/routes";
import { ChartSkeleton } from "@/shared/views/components/lazy";
import { useAuth } from "@/controllers/providers/auth-provider";
import { formatBytes, formatDate, formatNumber, relativeTime, useCan, useOrg } from "@/shared";
import { ActivityTimeline } from "@/features/foundation/activity/views/components/activity-timeline";
import { useDashboardOverview } from "@/features/dashboard/services/api";
import { SecurityScore, SystemHealth } from "@/features/dashboard/views/components/panels";
import { NotificationsCard, QuickActionsCard } from "@/features/dashboard/views/components/home-cards";
import { KpiWidget, PanelWidget, percentOf, type WidgetState } from "@/features/dashboard/views/components/widget";

// Recharts is client-only and heavy: load each chart in its own chunk, behind a same-size skeleton.
const ApiUsageChart = dynamic(() => import("@/features/dashboard/views/components/charts").then((m) => m.ApiUsageChart), {
  ssr: false,
  loading: () => <ChartSkeleton className="h-52" label="Loading API usage chart" />,
});
const WebhookChart = dynamic(() => import("@/features/dashboard/views/components/charts").then((m) => m.WebhookChart), {
  ssr: false,
  loading: () => <ChartSkeleton className="h-48" label="Loading webhook chart" />,
});

function greeting(date = new Date()) {
  const h = date.getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/** Shown once after the setup wizard (`?welcome=1`), dismissed by clearing the param. */
function WelcomeBanner({ organization }: { organization: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const reduce = useReducedMotion();
  const show = params.get("welcome") === "1";
  return (
    <AnimatePresence initial>
      {show && (
        <motion.div
          initial={reduce ? false : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.25 }}
          className="overflow-hidden"
        >
          <div role="status" className="relative overflow-hidden rounded-2xl bg-brand-gradient p-6 text-white shadow-glow">
            <div className="relative flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/20">
                <PartyPopper className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-extrabold tracking-tight">{organization} is live</h2>
                <p className="mt-1 max-w-2xl text-sm text-white/85">Your organization and first workspace are ready. Invite your team, then explore the modules from the sidebar.</p>
              </div>
              <button
                type="button"
                onClick={() => router.replace(routes.dashboard, { scroll: false })}
                className="rounded-lg p-1.5 text-white/80 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-white/50"
                aria-label="Dismiss welcome message"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const SUB_TONE: Record<string, "success" | "info" | "warning" | "secondary"> = { ACTIVE: "success", TRIALING: "info", PAST_DUE: "warning", CANCELED: "secondary" };
const label = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");

/**
 * Foundation dashboard: organization at a glance. Every widget is real data from
 * GET /dashboard/overview; widgets for modules the caller can't read are not shown.
 */
export function DashboardPage() {
  const { user } = useAuth();
  const { organization, role } = useOrg();
  const { data, isLoading, error, refetch, isFetching, dataUpdatedAt } = useDashboardOverview();
  const state: WidgetState = { loading: isLoading, error: !data ? error : null, onRetry: () => refetch() };
  const firstName = user?.name.split(" ")[0] ?? "there";

  const can = {
    workspaces: useCan("workspace:read"),
    billing: useCan("billing:read"),
    storage: useCan("storage:read"),
    people: useCan("member:read"),
    invite: useCan("member:invite"),
    departments: useCan("department:read"),
    teams: useCan("team:read"),
    roles: useCan("role:read"),
    apiKeys: useCan("apikey:read"),
    webhooks: useCan("webhook:read"),
    integrations: useCan("integration:read"),
    security: useCan("security:read"),
    activity: useCan("activity:read"),
    system: useCan("settings:read"),
  };

  const org = data?.organization;
  const sub = data?.subscription;
  const storage = data?.storage;
  const people = data?.people;

  return (
    <div className="grid gap-6">
      <WelcomeBanner organization={organization.name} />
      <PageHeader
        className="pb-0"
        eyebrow={
          <span className="font-mono text-2xs uppercase tracking-[0.14em] text-muted-foreground">
            {new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(new Date())}
          </span>
        }
        title={`${greeting()}, ${firstName}`}
        description={branding.welcome}
        actions={
          <>
            {dataUpdatedAt > 0 && <span className="text-xs text-muted-foreground" aria-live="polite">Updated {relativeTime(new Date(dataUpdatedAt))}</span>}
            <Button variant="outline" size="sm" leftIcon={<RefreshCw className={cn(isFetching && "animate-spin")} />} onClick={() => refetch()} disabled={isFetching}>
              Refresh
            </Button>
          </>
        }
      />

      {/* Organization hero */}
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <Avatar name={organization.name} src={org?.logoUrl ?? undefined} shape="square" size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-lg font-extrabold tracking-tight">{org?.name ?? organization.name}</h2>
              {org ? <Badge size="sm">{org.planName} plan</Badge> : isLoading ? <Skeleton className="h-5 w-16" /> : null}
              <Badge variant="secondary" size="sm" className="capitalize">
                {role.toLowerCase()}
              </Badge>
            </div>
            <p className="mt-0.5 truncate font-mono text-2xs text-muted-foreground">
              {organization.slug}.gavox.ai{org ? ` · Since ${formatDate(org.createdAt)}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={routes.organization}>Organization profile</Link>
            </Button>
            {can.invite && (
              <Button asChild size="sm" leftIcon={<Users />}>
                <Link href={`${routes.users}?action=invite`}>Invite people</Link>
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* KPIs */}
      <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" interval={0.04}>
        {can.workspaces && (
          <KpiWidget
            label="Workspace"
            icon={<Layers />}
            state={state}
            value={formatNumber(data?.workspaces?.active ?? 0)}
            hint={data?.workspaces?.archived ? `${data.workspaces.archived} archived` : "Active workspaces"}
            href={routes.workspaces}
          />
        )}
        {can.billing && (
          <KpiWidget
            label="Current plan"
            icon={<CreditCard />}
            tone="info"
            state={state}
            value={sub?.planName ?? "—"}
            hint={
              sub ? (
                <span className="flex flex-wrap items-center gap-1.5">
                  <Badge variant={SUB_TONE[sub.status] ?? "secondary"} size="sm" dot>
                    {label(sub.status)}
                  </Badge>
                  {sub.source === "free"
                    ? "No paid subscription"
                    : sub.cancelAtPeriodEnd
                      ? "Cancels at period end"
                      : sub.status === "TRIALING" && sub.trialEndsAt
                        ? `Trial ends ${formatDate(sub.trialEndsAt)}`
                        : sub.renewsAt
                          ? `Renews ${formatDate(sub.renewsAt)}`
                          : null}
                </span>
              ) : null
            }
            href={routes.billing}
          />
        )}
        {can.storage && (
          <KpiWidget
            label="Storage"
            icon={<HardDrive />}
            tone="neutral"
            state={state}
            value={formatBytes(storage?.usedBytes ?? 0)}
            meter={storage ? percentOf(storage.usedBytes, storage.quotaBytes) : null}
            hint={storage ? `${formatNumber(storage.fileCount)} files · ${storage.quotaBytes === null ? "Unlimited" : `of ${formatBytes(storage.quotaBytes)}`}` : null}
            href={routes.storage}
          />
        )}
        {can.people && (
          <KpiWidget
            label="Users"
            icon={<Users />}
            tone="success"
            state={state}
            value={formatNumber(people?.active ?? 0)}
            meter={people ? percentOf(people.active, people.seatLimit) : null}
            hint={people ? `${people.invited} invited${people.seatLimit !== null ? ` · ${people.seatLimit} seats` : ""}` : null}
            href={routes.users}
          />
        )}
        {can.departments && (
          <KpiWidget label="Departments" icon={<Network />} state={state} value={formatNumber(data?.departments?.total ?? 0)} hint="Organization structure" href={routes.departments} />
        )}
        {can.teams && <KpiWidget label="Teams" icon={<UsersRound />} state={state} value={formatNumber(data?.teams?.total ?? 0)} hint="Working groups" href={routes.teams} />}
        {can.roles && (
          <KpiWidget label="Custom roles" icon={<ShieldCheck />} tone="warning" state={state} value={formatNumber(data?.roles?.custom ?? 0)} hint="Plus 5 system roles" href={routes.roles} />
        )}
        {can.integrations && (
          <KpiWidget
            label="Integrations"
            icon={<Plug />}
            tone={data?.integrations?.errored ? "destructive" : "info"}
            state={state}
            value={
              <>
                {data?.integrations?.connected ?? 0}
                <span className="text-base font-semibold text-muted-foreground">/{data?.integrations?.total ?? 0}</span>
              </>
            }
            hint={data?.integrations?.errored ? `${data.integrations.errored} need attention` : "Connected apps"}
            href={routes.integrations}
          />
        )}
      </Stagger>

      {/* Developer platform */}
      {(can.apiKeys || can.webhooks) && (
        <Stagger className="grid gap-4 lg:grid-cols-3" interval={0.06}>
          {can.apiKeys && (
            <PanelWidget
              className={can.webhooks ? "lg:col-span-2" : "lg:col-span-3"}
              title="API usage"
              description={
                data?.apiUsage ? (
                  <span>
                    <span className="font-semibold text-foreground">{formatNumber(data.apiUsage.callsThisMonth)}</span> calls this month · {data.apiUsage.activeKeys} active{" "}
                    {data.apiUsage.activeKeys === 1 ? "key" : "keys"}
                  </span>
                ) : (
                  "Requests over the last 14 days"
                )
              }
              href={routes.apiKeys}
              hrefLabel="API keys"
              state={state}
              skeleton={<Skeleton className="h-52 w-full" />}
            >
              <ApiUsageChart data={data?.apiUsage?.last14Days ?? []} />
            </PanelWidget>
          )}
          {can.webhooks && (
            <PanelWidget
              title="Webhook events"
              description={
                data?.webhooks
                  ? `${formatNumber(data.webhooks.last7Days.total)} deliveries in 7 days${data.webhooks.successRate !== null ? ` · ${data.webhooks.successRate}% success` : ""}`
                  : "Deliveries in the last 7 days"
              }
              href={routes.webhooks}
              hrefLabel="Webhooks"
              state={state}
            >
              {data?.webhooks && <WebhookChart data={data.webhooks} />}
            </PanelWidget>
          )}
        </Stagger>
      )}

      {/* Consumption this billing period */}
      {can.billing && (
        <Stagger className="grid gap-4 sm:grid-cols-3" interval={0.05}>
          {(
            [
              { key: "aiCredits", label: "AI credits", icon: <Sparkles />, tone: "primary", unit: "credits" },
              { key: "voiceMinutes", label: "Voice minutes", icon: <AudioLines />, tone: "info", unit: "min" },
              { key: "whatsappMessages", label: "WhatsApp usage", icon: <MessageCircle />, tone: "success", unit: "messages" },
            ] as const
          ).map((u) => {
            const used = data?.usage?.[u.key] ?? 0;
            const limit = data?.usage?.limits[u.key] ?? null;
            return (
              <KpiWidget
                key={u.key}
                label={u.label}
                icon={u.icon}
                tone={u.tone}
                state={state}
                value={formatNumber(used)}
                meter={data?.usage ? percentOf(used, limit) : null}
                hint={data?.usage ? (limit === null ? `Unlimited ${u.unit} this month` : `of ${formatNumber(limit)} ${u.unit} this month`) : null}
                href={routes.billing}
              />
            );
          })}
        </Stagger>
      )}

      {/* Security and platform health */}
      {(can.security || can.system) && (
        <Stagger className={cn("grid gap-4", can.security && can.system && "lg:grid-cols-2")} interval={0.06}>
          {can.security && (
            <PanelWidget title="Security score" description="Based on your organization's security policies" href={routes.security} hrefLabel="Improve" state={state}>
              {data?.security && <SecurityScore data={data.security} />}
            </PanelWidget>
          )}
          {can.system && (
            <PanelWidget title="System health" description="Platform services" state={state}>
              {data?.system && <SystemHealth data={data.system} />}
            </PanelWidget>
          )}
        </Stagger>
      )}

      {/* Activity, notifications and shortcuts */}
      <Stagger className={cn("grid gap-4", can.activity ? "lg:grid-cols-3" : "lg:grid-cols-2")} interval={0.06}>
        {can.activity && (
          <PanelWidget
            className="lg:col-span-2 lg:row-span-2"
            title="Recent activities"
            description="The latest sign-ins and changes across the organization"
            href={routes.activity}
            state={state}
            skeleton={<ActivityTimeline items={undefined} loading compact />}
          >
            <ActivityTimeline items={data?.recentActivity} compact empty={<p className="py-8 text-center text-sm text-muted-foreground">No activity yet.</p>} />
          </PanelWidget>
        )}
        <NotificationsCard />
        <QuickActionsCard />
      </Stagger>

      {!isLoading && data && !Object.values(can).some(Boolean) && (
        <Card className="items-center gap-2 py-10 text-center">
          <Building2 className="size-8 text-muted-foreground" aria-hidden />
          <p className="font-semibold">Welcome to {organization.name}</p>
          <p className="max-w-md text-sm text-muted-foreground">Your role doesn't include any dashboard widgets yet. Ask an admin for access to the modules you need.</p>
        </Card>
      )}
    </div>
  );
}
