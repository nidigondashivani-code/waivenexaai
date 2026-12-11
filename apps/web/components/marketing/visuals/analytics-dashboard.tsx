"use client";

import { AreaChart, type ChartConfig } from "@wavenexa/ui-components/charts";
import { TrendingUp } from "lucide-react";
import { VisualFrame } from "@/components/marketing/feature-split";
import { analyticsKpis, analyticsSeries } from "@/lib/site";

const config = {
  resolved: { label: "Resolved by AI", color: "var(--primary)" },
  escalated: { label: "Escalated to humans", color: "var(--color-sky-brand-400)" },
} satisfies ChartConfig;

const compact = (v: number | string) => new Intl.NumberFormat("en", { notation: "compact" }).format(Number(v));

export function AnalyticsDashboard() {
  return (
    <VisualFrame title="analytics.wavenexa.ai / overview · last 8 months">
      <div className="flex flex-col gap-5 p-4 sm:p-6">
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {analyticsKpis.map((k) => (
            <div key={k.label} className="rounded-xl border border-primary/10 bg-white px-4 py-3">
              <dt className="text-[11px] font-medium text-muted-foreground">{k.label}</dt>
              <dd className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">{k.value}</span>
                <span className="inline-flex items-center gap-0.5 rounded-full bg-success/12 px-1.5 py-0.5 text-[10px] font-semibold text-success-700">
                  <TrendingUp className="size-3" />
                  {k.delta}
                </span>
              </dd>
            </div>
          ))}
        </dl>
        <div className="rounded-xl border border-primary/10 bg-white p-3 sm:p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
            <span className="text-sm font-bold text-foreground">Conversations by outcome</span>
            <span className="flex gap-3 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-primary" />Resolved by AI</span>
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-sky-brand-400" />Escalated</span>
            </span>
          </div>
          <AreaChart
            data={analyticsSeries}
            config={config}
            index="month"
            className="h-[240px] w-full sm:h-[280px]"
            valueFormatter={compact}
            yTickFormatter={compact}
          />
        </div>
      </div>
    </VisualFrame>
  );
}
