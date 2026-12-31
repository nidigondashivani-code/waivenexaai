import { ErrorState as DashboardError } from "@/shared/views/components/states";
import { transient } from "@/services/api/recovery";
import { StaleNotice } from "@/shared/views/components/recovery";
import { branding } from "@/config/branding";
import * as React from "react";
import { Link, dynamic } from "@/shared/controllers/router";
import { Alert, Badge, Button, Card, Skeleton, Stagger, StaggerItem, cn } from "@wavenexa/ui";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowUpRight,
  AudioLines,
  Bot,
  Clock,
  Copy,
  Disc3,
  HardDrive,
  Languages,
  Library,
  ListOrdered,
  MessagesSquare,
  PhoneCall,
  PhoneIncoming,
  PhoneOutgoing,
  Plus,
  RefreshCw,
  Server,
  SlidersHorizontal,
  Timer,
  WandSparkles,
} from "lucide-react";
import { ChartSkeleton } from "@/shared/views/components/lazy";
import { routes } from "@/config/routes";
import { formatBytes, relativeTime, useCan } from "@/shared";
import { KpiWidget, Meter, PanelWidget, percentOf, type WidgetState } from "@/features/dashboard/views/components/widget";
import { CallStatusBadge, DemoPill, HealthBadge, ProviderMark, VoicePage, formatCurrency, formatDelta, formatDuration, formatDurationShort, formatLatency, languageName, type VoiceDashboard } from "@/features/voice-platform/shared";
import { useVoiceDashboard } from "@/features/voice-platform/dashboard/services/api";

const dayFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
// Recharts is client-only and heavy: charts are code-split and render after hydration behind a
// same-height skeleton.
const CostAreaChart = dynamic(() => import("@/features/voice-platform/dashboard/views/components/dashboard-charts").then((m) => m.CostAreaChart), { ssr: false, loading: () => <ChartSkeleton className="h-48" /> });
const CallsByHourChart = dynamic(() => import("@/features/voice-platform/dashboard/views/components/dashboard-charts").then((m) => m.CallsByHourChart), { ssr: false, loading: () => <ChartSkeleton className="h-52" /> });

const callsHref = (tab: string) => `${routes.voice.calls}?tab=${tab}`;

/** Pulsing "live" dot. */
function LiveDot({ active, className }: { active: boolean; className?: string }) {
  return (
    <span className={cn("relative inline-flex size-2.5", className)} aria-hidden>
      {active && <span className="absolute inset-0 animate-ping rounded-full bg-success/60" />}
      <span className={cn("relative inline-flex size-2.5 rounded-full", active ? "bg-success" : "bg-muted-foreground/40")} />
    </span>
  );
}

function Hero({ data, loading }: { data: VoiceDashboard | undefined; loading: boolean }) {
  const reduce = useReducedMotion();
  const canCreate = useCan("voice:create");
  const canClone = useCan("voice:clone");
  const actions = [
    { label: "New voice agent", href: routes.voice.newAgent, icon: Plus, show: canCreate, primary: true },
    { label: "Voice library", href: routes.voice.library, icon: Library, show: true },
    { label: "Clone a voice", href: routes.voice.cloning, icon: Copy, show: canClone },
    { label: "Providers", href: routes.voice.providers, icon: Server, show: true },
  ].filter((a) => a.show);
  return (
    <motion.section
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.2, 0, 0, 1] }}
      aria-labelledby="voice-hero-title"
      className="relative overflow-hidden rounded-2xl border border-border bg-surface/70 p-5 shadow-sm backdrop-blur-md sm:p-6"
    >
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-primary/10 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-28 left-1/3 size-64 rounded-full bg-info/10 blur-3xl" />
      <div className="relative grid grid-cols-1 gap-5 @4xl/workspace:grid-cols-[minmax(0,1fr)_auto] @4xl/workspace:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="soft" size="sm" className="gap-1.5">
              <LiveDot active={!!data?.activeConversations} />
              {loading ? "Loading…" : data?.activeConversations ? `${data.activeConversations} live conversation${data.activeConversations === 1 ? "" : "s"}` : "No live calls"}
            </Badge>
            <DemoPill>Telephony simulated</DemoPill>
          </div>
          <h2 id="voice-hero-title" className="mt-3 text-xl font-extrabold tracking-tight sm:text-2xl">
            Your AI voice workforce
          </h2>
          <div className="mt-1 max-w-2xl text-sm text-muted-foreground">
            {loading || !data ? (
              <Skeleton className="h-4 w-72 max-w-full" />
            ) : (
              <>
                {data.activeAgents} of {data.totalAgents} agents live · {data.callsToday.toLocaleString()} calls today · {data.voiceMinutes.used.toLocaleString()} voice minutes this month
              </>
            )}
          </div>
        </div>
        <nav aria-label="Quick actions" className="grid grid-cols-1 min-[375px]:grid-cols-2 gap-2 sm:flex sm:flex-wrap lg:justify-end">
          {actions.map((a) => (
            <Button key={a.label} asChild variant={a.primary ? "primary" : "outline"} size="sm" leftIcon={<a.icon />} className="justify-start sm:justify-center">
              <Link href={a.href}>{a.label}</Link>
            </Button>
          ))}
        </nav>
      </div>
    </motion.section>
  );
}

function CostPanel({ data, state }: { data: VoiceDashboard | undefined; state: WidgetState }) {
  const rows = React.useMemo(() => (data?.cost.byDay ?? []).map((d) => ({ day: dayFmt.format(new Date(`${d.date}T00:00:00Z`)), cost: d.cost })), [data]);
  return (
    <PanelWidget title="Cost analytics" description="Provider spend for synthesis and transcription" href={routes.voice.analytics} hrefLabel="Analytics" state={state} className="@4xl/workspace:col-span-2">
      {data && (
        <div className="grid gap-4">
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,7rem),1fr))] gap-2">
            {[
              ["Today", data.cost.today],
              ["This month", data.cost.month],
              ["Projected", data.cost.projected],
            ].map(([label, v]) => (
              <div key={label as string} className="min-w-0 rounded-xl bg-muted/50 px-3 py-2.5">
                <dt className="truncate text-xs text-muted-foreground">{label}</dt>
                <dd className="truncate text-lg font-extrabold tabular-nums">{formatCurrency(v as number)}</dd>
              </div>
            ))}
          </dl>
          <CostAreaChart rows={rows} />
          <table className="sr-only">
            <caption>Cost per day, last 14 days</caption>
            <tbody>
              {rows.map((r) => (
                <tr key={r.day}>
                  <td>{r.day}</td>
                  <td>{formatCurrency(r.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PanelWidget>
  );
}

function ApiHealthPanel({ data, state }: { data: VoiceDashboard | undefined; state: WidgetState }) {
  return (
    <PanelWidget title="API health" description="Voice provider status and latency" href={routes.voice.providers} hrefLabel="Providers" state={state}>
      {data &&
        (data.apiHealth.length ? (
          <ul className="grid gap-2">
            {data.apiHealth.map((p) => (
              <li key={p.providerKey} className="flex min-w-0 items-center gap-3 rounded-xl border border-border/70 p-3">
                <ProviderMark providerKey={p.providerKey} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{p.name}</p>
                  <p className="text-xs text-muted-foreground">Latency {formatLatency(p.latencyMs)}</p>
                </div>
                <HealthBadge status={p.status} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-6 text-center text-sm text-muted-foreground">No providers enabled.</p>
        ))}
      {data && data.providers.connected === 0 && (
        <p className="text-xs text-muted-foreground">Health is &ldquo;unknown&rdquo; until a provider API key is added and tested.</p>
      )}
    </PanelWidget>
  );
}

function CallsByHourPanel({ data, state }: { data: VoiceDashboard | undefined; state: WidgetState }) {
  const rows = React.useMemo(() => (data?.callsByHour ?? []).map((h) => ({ hour: `${String(h.hour).padStart(2, "0")}h`, calls: h.calls })), [data]);
  const peak = data?.callsByHour.reduce((best, h) => (h.calls > best.calls ? h : best), { hour: 0, calls: 0 });
  return (
    <PanelWidget
      title="Calls by hour"
      description={peak && peak.calls ? `Busiest hour today: ${String(peak.hour).padStart(2, "0")}:00 (${peak.calls} calls)` : "Today, in the call engine's time zone"}
      href={callsHref("history")}
      hrefLabel="Call history"
      state={state}
      className="@4xl/workspace:col-span-2"
    >
      {data && (data.callsToday ? <CallsByHourChart rows={rows} /> : <p className="grid h-52 place-items-center text-sm text-muted-foreground">No calls yet today.</p>)}
    </PanelWidget>
  );
}

function RecentCallsPanel({ data, state }: { data: VoiceDashboard | undefined; state: WidgetState }) {
  return (
    <PanelWidget title="Recent calls" description="Latest inbound and outbound calls" href={callsHref("history")} state={state}>
      {data &&
        (data.recentCalls.length ? (
          <ul className="-mx-2 grid min-w-0">
            {data.recentCalls.map((c) => {
              const Icon = c.direction === "inbound" ? PhoneIncoming : PhoneOutgoing;
              return (
                <li key={c.id} className="min-w-0">
                  <Link href={`${routes.voice.calls}?tab=history&call=${c.id}`} className="flex min-w-0 items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                      <Icon className="size-4" aria-hidden />
                      <span className="sr-only">{c.direction}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{c.customer.name}</span>
                      <span className="block truncate text-2xs text-muted-foreground">
                        {c.agent?.name ?? "Unassigned"} · {c.startedAt || c.queuedAt ? relativeTime((c.startedAt ?? c.queuedAt)!) : "—"} · {formatDuration(c.durationSec)}
                      </span>
                    </span>
                    <CallStatusBadge status={c.status} />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">No calls yet.</p>
        ))}
    </PanelWidget>
  );
}

function LanguagesPanel({ data, state }: { data: VoiceDashboard | undefined; state: WidgetState }) {
  return (
    <PanelWidget title="Languages" description="Spoken by your voice agents" href={routes.voice.agents} hrefLabel="Agents" state={state} skeleton={<Skeleton className="h-16 w-full" />}>
      {data &&
        (data.languages.length ? (
          <ul className="flex flex-wrap gap-1.5" aria-label="Languages in use">
            {data.languages.map((l) => (
              <li key={l}>
                <Badge variant="secondary" size="md" title={l}>
                  {languageName(l)}
                </Badge>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No agents yet.</p>
        ))}
    </PanelWidget>
  );
}

/** Voice Platform home: everything about voice at a glance (live data, refreshed every 15 s). */
export function VoiceDashboardPage() {
  const { data, isLoading, error, refetch, isFetching, dataUpdatedAt } = useVoiceDashboard();
  const state: WidgetState = { loading: isLoading, error: !data ? error : null, onRetry: () => refetch() };
  if (error && (!data || !transient(error))) return <DashboardError error={error} onRetry={() => void refetch({ cancelRefetch: false })} />;
  const delta = data ? (data.callsYesterday ? ((data.callsToday - data.callsYesterday) / data.callsYesterday) * 100 : data.callsToday ? 100 : 0) : 0;
  const minutesPct = data ? percentOf(data.voiceMinutes.used, data.voiceMinutes.limit) : null;

  return (
    <VoicePage
      title={`${branding.name} Dashboard`}
      icon="AudioLines"
      description={branding.welcome}
      actions={
        <>
          {dataUpdatedAt > 0 && (
            <span className="hidden text-xs text-muted-foreground sm:inline" aria-live="polite">
              Updated {relativeTime(new Date(dataUpdatedAt))}
            </span>
          )}
          <Button variant="outline" size="sm" leftIcon={<RefreshCw className={cn(isFetching && "animate-spin")} />} onClick={() => refetch()} disabled={isFetching}>
            Refresh
          </Button>
        </>
      }
    >
      {error && <StaleNotice busy={isFetching} retry={() => refetch({ cancelRefetch: false })} />}
      <Hero data={data} loading={isLoading} />

      {data && data.providers.connected === 0 && (
        <Alert
          variant="info"
          title="Demo mode: no voice provider is connected"
          action={
            <Button asChild size="sm" variant="outline" rightIcon={<ArrowUpRight />}>
              <Link href={routes.voice.providers}>Connect a provider</Link>
            </Button>
          }
        >
          Previews use your browser&apos;s speech engine and no telephony carrier is connected, so calls are simulated. Add an ElevenLabs API key under Voice Providers for real voices.
        </Alert>
      )}

      <Stagger className="grid grid-cols-1 gap-4 @xl/workspace:grid-cols-2 @5xl/workspace:grid-cols-4">
        <KpiWidget label="Active voice agents" icon={<Bot />} value={data?.activeAgents} hint={data ? `${data.totalAgents} agents in total` : undefined} href={routes.voice.agents} state={state} />
        <KpiWidget
          label="Voice providers"
          icon={<Server />}
          tone={data && data.providers.connected === 0 ? "warning" : "primary"}
          value={data ? `${data.providers.connected}/${data.providers.total}` : null}
          hint={data ? (data.providers.demo ? `${data.providers.demo} in demo mode` : "All connected") : undefined}
          href={routes.voice.providers}
          state={state}
        />
        <KpiWidget label="Available voices" icon={<Library />} tone="info" value={data?.availableVoices.toLocaleString()} hint="In the voice library" href={routes.voice.library} state={state} />
        <KpiWidget label="Voice profiles" icon={<SlidersHorizontal />} tone="info" value={data?.profiles} hint="Reusable voice settings" href={routes.voice.profiles} state={state} />
        <KpiWidget
          label="Calls today"
          icon={<PhoneCall />}
          tone="success"
          value={data?.callsToday.toLocaleString()}
          hint={
            data ? (
              <span className="inline-flex items-center gap-1.5">
                <Badge variant={delta >= 0 ? "success" : "destructive"} size="sm">
                  {formatDelta(delta)}
                </Badge>
                vs {data.callsYesterday} yesterday
              </span>
            ) : undefined
          }
          href={callsHref("history")}
          state={state}
        />
        <KpiWidget label="Avg call duration" icon={<Timer />} tone="neutral" value={data ? formatDurationShort(data.avgCallDurationSec) : null} hint="Answered calls, last 30 days" href={routes.voice.analytics} state={state} />
        <KpiWidget
          label="Voice minutes"
          icon={<Clock />}
          tone={minutesPct !== null && minutesPct >= 90 ? "destructive" : minutesPct !== null && minutesPct >= 75 ? "warning" : "primary"}
          value={data?.voiceMinutes.used.toLocaleString()}
          meter={minutesPct}
          hint={data ? `of ${data.voiceMinutes.limit.toLocaleString()} this month` : undefined}
          href={routes.voice.analytics}
          state={state}
        />
        <KpiWidget label="Pending calls" icon={<ListOrdered />} tone="warning" value={data?.pendingCalls} hint="Queued, ringing or scheduled today" href={callsHref("live")} state={state} />
        <KpiWidget
          label="Active conversations"
          icon={<MessagesSquare />}
          tone="success"
          value={
            data ? (
              <span className="inline-flex items-center gap-2">
                {data.activeConversations}
                <LiveDot active={data.activeConversations > 0} />
              </span>
            ) : null
          }
          hint="Calls in progress right now"
          href={callsHref("live")}
          state={state}
        />
        <KpiWidget
          label="Voice clones"
          icon={<WandSparkles />}
          tone="info"
          value={data?.clones.total}
          hint={data ? (data.clones.processing ? `${data.clones.processing} processing` : "All ready") : undefined}
          href={routes.voice.cloning}
          state={state}
        />
        <KpiWidget label="Storage used" icon={<HardDrive />} tone="neutral" value={data ? formatBytes(data.storageUsedBytes) : null} hint="Recordings and clone samples" href={routes.voice.recordings} state={state} />
        <KpiWidget label="Languages" icon={<Languages />} tone="info" value={data?.languages.length} hint={data ? data.languages.slice(0, 3).map(languageName).join(", ") || "—" : undefined} href={routes.voice.agents} state={state} />
      </Stagger>

      <Stagger className="grid grid-cols-1 gap-4 @4xl/workspace:grid-cols-3">
        <CostPanel data={data} state={state} />
        <ApiHealthPanel data={data} state={state} />
      </Stagger>

      <Stagger className="grid grid-cols-1 gap-4 @4xl/workspace:grid-cols-3">
        <CallsByHourPanel data={data} state={state} />
        <LanguagesPanel data={data} state={state} />
      </Stagger>

      <Stagger className="grid grid-cols-1 gap-4 @4xl/workspace:grid-cols-3">
        <RecentCallsPanel data={data} state={state} />
        <StaggerItem className="min-w-0 @4xl/workspace:col-span-2">
          <Card className="h-full gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold tracking-tight">Operations</h3>
                <p className="text-sm text-muted-foreground">Jump to the call engine, transcripts and recordings.</p>
              </div>
              <AudioLines className="size-5 text-primary" aria-hidden />
            </div>
            <ul className="grid gap-2 sm:grid-cols-3">
              {[
                { href: callsHref("live"), label: "Live calls", hint: data ? `${data.activeConversations} active · ${data.pendingCalls} pending` : "Live board", icon: PhoneCall },
                { href: routes.voice.conversations, label: "Conversations", hint: "Transcripts, intents and AI decisions", icon: MessagesSquare },
                { href: routes.voice.recordings, label: "Recordings", hint: data ? `${formatBytes(data.storageUsedBytes)} stored` : "Call audio", icon: Disc3 },
              ].map((l) => (
                <li key={l.label}>
                  <Link
                    href={l.href}
                    className="group flex h-full flex-col gap-2 rounded-xl border border-border/70 p-3 text-sm transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:bg-primary/[0.03] hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                      <l.icon className="size-4" aria-hidden />
                    </span>
                    <span className="font-semibold">{l.label}</span>
                    <span className="text-xs text-muted-foreground">{l.hint}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {data && (
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Voice minutes this month</span>
                  <span className="tabular-nums">
                    {data.voiceMinutes.used.toLocaleString()} / {data.voiceMinutes.limit.toLocaleString()}
                  </span>
                </div>
                <Meter value={minutesPct ?? 0} label="Voice minutes" />
              </div>
            )}
          </Card>
        </StaggerItem>
      </Stagger>
    </VoicePage>
  );
}
