import { AreaChart, BarChart, DonutChart, LineChart, Sparkline, type ChartConfig } from "@wavenexa/ui/charts";
import { formatCurrency, formatLatency, type VoiceAnalytics } from "@/features/voice-platform/shared";

/**
 * Recharts-backed charts for the analytics page. Kept in their own module so the page loads them
 * with `dynamic()` (src/shared/controllers/router) and the charting library stays out of the initial bundle.
 */

export type AnalyticsChartRow = VoiceAnalytics["series"][number] & { day: string };

const CALLS_CONFIG: ChartConfig = { calls: { label: "Calls", color: "var(--chart-1)" }, successful: { label: "Successful", color: "var(--chart-2)" } };
const MINUTES_CONFIG: ChartConfig = { minutes: { label: "Minutes", color: "var(--chart-3)" } };
const COST_CONFIG: ChartConfig = { cost: { label: "Cost", color: "var(--chart-1)" } };
const LATENCY_CONFIG: ChartConfig = { latencyMs: { label: "Avg latency", color: "var(--chart-2)" } };
const ERRORS_CONFIG: ChartConfig = { errors: { label: "Errors", color: "var(--chart-4)" } };

export function KpiSparkline({ data, color }: { data: number[]; color: string }) {
  return <Sparkline data={data} color={color} />;
}

export function CallsAreaChart({ rows }: { rows: AnalyticsChartRow[] }) {
  return <AreaChart data={rows} config={CALLS_CONFIG} index="day" className="h-64 w-full" showLegend />;
}

export function OutcomesDonutChart({ outcomes, colors, total }: { outcomes: VoiceAnalytics["outcomes"]; colors: Record<string, string>; total: number }) {
  const config: ChartConfig = Object.fromEntries(outcomes.map((o) => [o.label, { label: o.label, color: colors[o.label] ?? "var(--chart-1)" }]));
  return <DonutChart data={outcomes} config={config} nameKey="label" valueKey="value" className="mx-auto max-w-52" centerValue={total.toLocaleString()} centerLabel="calls" />;
}

export function MinutesBarChart({ rows }: { rows: AnalyticsChartRow[] }) {
  return <BarChart data={rows} config={MINUTES_CONFIG} index="day" className="h-56 w-full" />;
}

export function CostLineChart({ rows }: { rows: AnalyticsChartRow[] }) {
  return <LineChart data={rows} config={COST_CONFIG} index="day" className="h-56 w-full" valueFormatter={(v) => formatCurrency(Number(v))} yTickFormatter={(v) => `$${v}`} />;
}

export function LatencyErrorsCharts({ rows }: { rows: AnalyticsChartRow[] }) {
  return (
    <div className="grid grid-cols-1 gap-2">
      <LineChart data={rows} config={LATENCY_CONFIG} index="day" className="h-32 w-full" valueFormatter={(v) => formatLatency(Number(v))} yTickFormatter={(v) => `${v}`} />
      <BarChart data={rows} config={ERRORS_CONFIG} index="day" className="h-24 w-full" showGrid={false} />
    </div>
  );
}
