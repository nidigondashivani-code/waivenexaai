import { transient } from "@/services/api/recovery";
import { StaleNotice } from "@/shared/views/components/recovery";
import * as React from "react";
import { usePathname, useRouter, useSearchParams, dynamic } from "@/shared/controllers/router";
import { Badge, Button, Card, CardDescription, CardHeader, CardTitle, Skeleton, Stagger, StaggerItem, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, cn } from "@wavenexa/ui";
import { ArrowDownRight, ArrowUpRight, Download, Minus } from "lucide-react";
import { ChartSkeleton } from "@/shared/views/components/lazy";
import { ErrorState, WidgetGridSkeleton, formatNumber } from "@/shared";
import {
  AgentAvatarTile,
  ProviderMark,
  VoicePage,
  formatCurrency,
  formatDelta,
  formatDurationShort,
  formatLatency,
  formatPercent,
  languageName,
  useAgentOptions,
  type AnalyticsRange,
  type VoiceAnalytics,
} from "@/features/voice-platform/shared";
import { useExportAnalytics, useVoiceAnalytics } from "@/features/voice-platform/analytics/services/api";

const RANGES: { value: AnalyticsRange; label: string }[] = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
];
const dayFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const label = (date: string) => dayFmt.format(new Date(`${date}T00:00:00Z`));

// Recharts is client-only and heavy: each chart is code-split and rendered after hydration, with a
// skeleton of the same height so nothing shifts when it arrives. They all share one chunk.
const KpiSparkline = dynamic(() => import("@/features/voice-platform/analytics/views/components/analytics-charts").then((m) => m.KpiSparkline), { ssr: false, loading: () => null });
const CallsAreaChart = dynamic(() => import("@/features/voice-platform/analytics/views/components/analytics-charts").then((m) => m.CallsAreaChart), { ssr: false, loading: () => <ChartSkeleton className="h-64" /> });
const OutcomesDonutChart = dynamic(() => import("@/features/voice-platform/analytics/views/components/analytics-charts").then((m) => m.OutcomesDonutChart), {
  ssr: false,
  loading: () => <ChartSkeleton className="mx-auto aspect-square h-auto w-full max-w-52" />,
});
const MinutesBarChart = dynamic(() => import("@/features/voice-platform/analytics/views/components/analytics-charts").then((m) => m.MinutesBarChart), { ssr: false, loading: () => <ChartSkeleton className="h-56" /> });
const CostLineChart = dynamic(() => import("@/features/voice-platform/analytics/views/components/analytics-charts").then((m) => m.CostLineChart), { ssr: false, loading: () => <ChartSkeleton className="h-56" /> });
const LatencyErrorsCharts = dynamic(() => import("@/features/voice-platform/analytics/views/components/analytics-charts").then((m) => m.LatencyErrorsCharts), { ssr: false, loading: () => <ChartSkeleton className="h-58" /> });

const OUTCOME_COLORS: Record<string, string> = {
  Completed: "var(--chart-2)",
  Transferred: "var(--chart-1)",
  Voicemail: "var(--chart-3)",
  Missed: "var(--chart-5)",
  Failed: "var(--chart-4)",
  "In progress": "var(--chart-1)",
};

function RangePicker({ value, onChange }: { value: AnalyticsRange; onChange: (v: AnalyticsRange) => void }) {
  return (
    <div role="radiogroup" aria-label="Time range" className="inline-flex rounded-lg border border-border bg-surface p-0.5 shadow-xs">
      {RANGES.map((r) => (
        <button
          key={r.value}
          type="button"
          role="radio"
          aria-checked={value === r.value}
          onClick={() => onChange(r.value)}
          className={cn(
            "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === r.value ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {r.label}
        </button>
      ))}
    </div>
  );
}

function DeltaBadge({ value, invert }: { value: number | undefined; invert?: boolean }) {
  if (value === undefined) return null;
  const good = invert ? value < 0 : value > 0;
  const flat = Math.abs(value) < 0.05;
  const Icon = flat ? Minus : value > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <Badge variant={flat ? "secondary" : good ? "success" : "destructive"} size="sm" className="gap-0.5">
      <Icon aria-hidden />
      {formatDelta(value)}
    </Badge>
  );
}

function Kpi({ title, value, delta, invert, spark, color = "var(--chart-1)", hint }: { title: string; value: string; delta?: number; invert?: boolean; spark: number[]; color?: string; hint?: string }) {
  return (
    <StaggerItem className="h-full min-w-0">
      <Card padding="sm" className="h-full gap-1.5 transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-md">
        <div className="flex items-start justify-between gap-2">
          <span className="truncate text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</span>
          <DeltaBadge value={delta} invert={invert} />
        </div>
        <div className="text-2xl font-extrabold tracking-tight tabular-nums">{value}</div>
        <div className="h-9" aria-hidden>
          {spark.length > 1 && <KpiSparkline data={spark} color={color} />}
        </div>
        <div className="text-2xs text-muted-foreground">{hint ?? (delta !== undefined ? "vs previous period" : "this period")}</div>
      </Card>
    </StaggerItem>
  );
}

function ChartCard({ title, description, className, children }: { title: string; description?: string; className?: string; children: React.ReactNode }) {
  return (
    <StaggerItem className={cn("min-w-0", className)}>
      <Card className="h-full min-w-0">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </CardHeader>
        {children}
      </Card>
    </StaggerItem>
  );
}

function Kpis({ a }: { a: VoiceAnalytics }) {
  const t = a.totals;
  const s = a.series;
  return (
    <Stagger className="grid grid-cols-1 gap-4 @lg/workspace:grid-cols-2 @4xl/workspace:grid-cols-3 @7xl/workspace:grid-cols-5">
      <Kpi title="Calls" value={t.calls.toLocaleString()} delta={a.deltas.calls} spark={s.map((d) => d.calls)} />
      <Kpi title="Success rate" value={formatPercent(t.successRate)} delta={a.deltas.successRate} spark={s.map((d) => (d.calls ? d.successful / d.calls : 0))} color="var(--chart-2)" />
      <Kpi title="Avg duration" value={formatDurationShort(t.avgDurationSec)} delta={a.deltas.avgDurationSec} spark={s.map((d) => (d.calls ? d.minutes / d.calls : 0))} color="var(--chart-3)" />
      <Kpi title="CSAT" value={t.csat ? `${t.csat.toFixed(2)} / 5` : "—"} delta={a.deltas.csat} spark={s.map((d) => d.successful)} color="var(--chart-2)" hint="Estimated from sentiment" />
      <Kpi title="Escalations" value={t.escalations.toLocaleString()} spark={s.map((d) => d.escalations)} color="var(--chart-5)" hint={t.calls ? `${formatPercent(t.escalations / t.calls)} of calls` : undefined} />
      <Kpi title="Transfers" value={t.transfers.toLocaleString()} spark={s.map((d) => d.transfers)} color="var(--chart-5)" hint={t.calls ? `${formatPercent(t.transfers / t.calls)} of calls` : undefined} />
      <Kpi title="Cost" value={formatCurrency(t.cost)} delta={a.deltas.cost} invert spark={s.map((d) => d.cost)} hint={`${formatNumber(t.characters)} characters · ${t.minutes.toLocaleString()} min`} />
      <Kpi title="Avg latency" value={formatLatency(t.avgLatencyMs)} delta={a.deltas.avgLatencyMs} invert spark={s.map((d) => d.latencyMs)} color="var(--chart-2)" />
      <Kpi title="Error rate" value={formatPercent(t.errorRate, 2)} spark={s.map((d) => d.errors)} color="var(--chart-4)" hint="Failed provider requests" />
      <Kpi title="Voice minutes" value={t.minutes.toLocaleString()} spark={s.map((d) => d.minutes)} color="var(--chart-3)" hint="Talk time this period" />
    </Stagger>
  );
}

function Charts({ a }: { a: VoiceAnalytics }) {
  const rows = React.useMemo(() => a.series.map((s) => ({ ...s, day: label(s.date) })), [a.series]);
  const totalOutcomes = a.outcomes.reduce((t, o) => t + o.value, 0);
  return (
    <Stagger className="grid grid-cols-1 gap-4 @4xl/workspace:grid-cols-3">
      <ChartCard title="Calls vs successful" description="Completed or transferred to a person" className="@4xl/workspace:col-span-2">
        <CallsAreaChart rows={rows} />
      </ChartCard>
      <ChartCard title="Outcomes" description="How calls ended">
        {totalOutcomes ? (
          <div className="grid grid-cols-1 gap-4">
            <OutcomesDonutChart outcomes={a.outcomes} colors={OUTCOME_COLORS} total={totalOutcomes} />
            <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
              {a.outcomes.map((o) => (
                <li key={o.label} className="flex min-w-0 items-center gap-2">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: OUTCOME_COLORS[o.label] }} aria-hidden />
                  <span className="truncate">{o.label}</span>
                  <span className="ml-auto tabular-nums text-muted-foreground">{formatPercent(o.value / totalOutcomes, 0)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="grid h-48 place-items-center text-sm text-muted-foreground">No calls in this period.</p>
        )}
      </ChartCard>
      <ChartCard title="Voice minutes" description="Talk time per day">
        <MinutesBarChart rows={rows} />
      </ChartCard>
      <ChartCard title="Cost" description="Synthesis and transcription spend per day">
        <CostLineChart rows={rows} />
      </ChartCard>
      <ChartCard title="Latency & errors" description="Avg response latency and failed requests">
        <LatencyErrorsCharts rows={rows} />
      </ChartCard>
      <div className="sr-only">
        <table>
        <caption>Daily voice metrics</caption>
        <thead>
          <tr>
            <th>Date</th>
            <th>Calls</th>
            <th>Successful</th>
            <th>Minutes</th>
            <th>Cost</th>
            <th>Latency</th>
            <th>Errors</th>
          </tr>
        </thead>
        <tbody>
          {a.series.map((s) => (
            <tr key={s.date}>
              <td>{s.date}</td>
              <td>{s.calls}</td>
              <td>{s.successful}</td>
              <td>{s.minutes}</td>
              <td>{s.cost}</td>
              <td>{s.latencyMs}</td>
              <td>{s.errors}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </Stagger>
  );
}

function Tables({ a }: { a: VoiceAnalytics }) {
  const agents = useAgentOptions();
  const avatarOf = (id: string) => agents.data?.find((x) => x.id === id);
  const langTotal = a.byLanguage.reduce((t, l) => t + l.calls, 0);
  return (
    <Stagger className="grid grid-cols-1 gap-4 @2xl/workspace:grid-cols-2">
      <ChartCard title="Top performing agents" description="By call volume, with success rate and CSAT">
        {a.topAgents.length ? (
          <Table aria-label="Top performing agents" density="compact">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Agent</TableHead>
                <TableHead className="text-right">Calls</TableHead>
                <TableHead className="text-right">Success</TableHead>
                <TableHead className="hidden text-right sm:table-cell">CSAT</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Avg</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {a.topAgents.map((t) => {
                const ag = avatarOf(t.agentId);
                return (
                  <TableRow key={t.agentId}>
                    <TableCell>
                      <div className="flex min-w-0 items-center gap-2">
                        {ag ? <AgentAvatarTile avatar={ag.avatar} name={ag.name} size="sm" /> : <span className="grid size-8 place-items-center rounded-lg bg-muted text-xs font-bold">{t.name.slice(0, 1)}</span>}
                        <span className="truncate font-semibold">{t.name}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{t.calls.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatPercent(t.successRate)}</TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">{t.csat ? t.csat.toFixed(2) : "—"}</TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">{formatDurationShort(t.avgDurationSec)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">No agent calls in this period.</p>
        )}
      </ChartCard>
      <ChartCard title="Provider usage" description="Requests, characters, cost and reliability per provider">
        {a.byProvider.length ? (
          <Table aria-label="Provider usage" density="compact">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Provider</TableHead>
                <TableHead className="text-right">Requests</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Characters</TableHead>
                <TableHead className="text-right">Cost</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Latency</TableHead>
                <TableHead className="text-right">Errors</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {a.byProvider.map((p) => (
                <TableRow key={p.providerKey}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <ProviderMark providerKey={p.providerKey} size="sm" />
                      <span className="font-semibold">{p.name}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatNumber(p.requests)}</TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">{formatNumber(p.characters)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(p.cost)}</TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">{formatLatency(p.avgLatencyMs)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatPercent(p.errorRate, 2)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">No provider requests in this period.</p>
        )}
      </ChartCard>
      <ChartCard title="Languages" description="Calls by caller language">
        {a.byLanguage.length ? (
          <ul className="grid gap-3">
            {a.byLanguage.map((l) => {
              const pct = langTotal ? (l.calls / langTotal) * 100 : 0;
              return (
                <li key={l.language} className="grid gap-1">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate font-medium">
                      {languageName(l.language)} <span className="text-xs text-muted-foreground">{l.language}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {l.calls.toLocaleString()} · {pct.toFixed(0)}%
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`${languageName(l.language)} share`} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No calls in this period.</p>
        )}
      </ChartCard>
      <ChartCard title="Errors" description="Provider errors and failed calls">
        {a.errors.length ? (
          <Table aria-label="Errors" density="compact">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Code</TableHead>
                <TableHead className="hidden sm:table-cell">Description</TableHead>
                <TableHead className="text-right">Count</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {a.errors.map((e) => (
                <TableRow key={e.code}>
                  <TableCell>
                    <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{e.code}</code>
                    <p className="mt-1 text-xs text-muted-foreground sm:hidden">{e.message}</p>
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground sm:table-cell">{e.message}</TableCell>
                  <TableCell className="text-right tabular-nums">{e.count.toLocaleString()}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">No errors in this period. 🎉</p>
        )}
      </ChartCard>
    </Stagger>
  );
}

/** Voice analytics: volume, quality, cost, latency and errors for 7, 30 or 90 days. */
export function VoiceAnalyticsPage() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const range = (RANGES.some((r) => r.value === params.get("range")) ? params.get("range") : "30d") as AnalyticsRange;
  const { data, isLoading, error, refetch, isFetching } = useVoiceAnalytics(range);
  const exportCsv = useExportAnalytics();
  const [exporting, setExporting] = React.useState(false);
  const setRange = (r: AnalyticsRange) => router.replace(r === "30d" ? pathname : `${pathname}?range=${r}`, { scroll: false });

  return (
    <VoicePage
      title="Voice Analytics"
      icon="ChartNoAxesCombined"
      description="Call volume, outcomes, quality, cost, latency and errors across every voice agent and provider."
      actions={
        <>
          <RangePicker value={range} onChange={setRange} />
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Download />}
            loading={exporting}
            onClick={async () => {
              setExporting(true);
              try {
                await exportCsv(range);
              } finally {
                setExporting(false);
              }
            }}
          >
            Export CSV
          </Button>
        </>
      }
    >
      {error && data && transient(error) && <StaleNotice retry={() => refetch({ cancelRefetch: false })} busy={isFetching} />}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-4">
          <WidgetGridSkeleton count={10} />
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      ) : error && (!data || !transient(error)) ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : data ? (
        <div className={cn("grid min-w-0 grid-cols-1 gap-6 transition-opacity", isFetching && data.range !== range && "opacity-60")} aria-busy={isFetching || undefined}>
          <Kpis a={data} />
          <Charts a={data} />
          <Tables a={data} />
        </div>
      ) : null}
    </VoicePage>
  );
}
