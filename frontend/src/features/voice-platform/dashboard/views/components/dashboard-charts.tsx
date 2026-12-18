import { AreaChart, BarChart, type ChartConfig } from "@wavenexa/ui/charts";
import { formatCurrency } from "@/features/voice-platform/shared";

/** Recharts-backed charts for the voice dashboard, loaded with `dynamic()` (src/shared/controllers/router). */

const COST_CONFIG: ChartConfig = { cost: { label: "Cost", color: "var(--chart-1)" } };
const HOUR_CONFIG: ChartConfig = { calls: { label: "Calls", color: "var(--chart-2)" } };

export function CostAreaChart({ rows }: { rows: { day: string; cost: number }[] }) {
  return <AreaChart data={rows} config={COST_CONFIG} index="day" className="h-48 w-full" valueFormatter={(v) => formatCurrency(Number(v))} yTickFormatter={(v) => `$${v}`} />;
}

export function CallsByHourChart({ rows }: { rows: { hour: string; calls: number }[] }) {
  return <BarChart data={rows} config={HOUR_CONFIG} index="hour" className="h-52 w-full" yTickFormatter={(v) => String(v)} />;
}
