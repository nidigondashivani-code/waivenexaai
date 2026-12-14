"use client";

import { cn } from "@wavenexa/ui-components";
import { BarChart, type ChartConfig } from "@wavenexa/ui-components/charts";
import { Activity } from "lucide-react";
import { formatNumber } from "../../shared";
import type { ApiKeyUsage } from "../types";

const CHART: ChartConfig = {
  ok: { label: "Successful", color: "var(--chart-1)" },
  errors: { label: "Errors", color: "var(--destructive)" },
};

const shortDay = (iso: string) => new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

/** 30-day stacked bar chart of successful vs failed requests. */
export function UsageChart({ usage, className }: { usage: ApiKeyUsage; className?: string }) {
  const data = usage.daily.map((d) => ({ day: shortDay(d.date), ok: d.count - d.errors, errors: d.errors }));
  if (usage.totals.requests === 0) {
    return (
      <div className={cn("grid h-40 place-items-center rounded-xl border border-dashed border-border text-center text-sm text-muted-foreground", className)}>
        <div className="grid justify-items-center gap-2">
          <Activity className="size-5" aria-hidden />
          No requests in the last 30 days
        </div>
      </div>
    );
  }
  return (
    <figure className={className} aria-label={`${usage.totals.requests} requests in the last 30 days`}>
      <BarChart data={data} config={CHART} index="day" stacked className="h-48 w-full" yTickFormatter={(v) => formatNumber(v)} />
    </figure>
  );
}
