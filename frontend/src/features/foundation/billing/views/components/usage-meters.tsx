import * as React from "react";
import { Badge, Progress, Skeleton, cn } from "@wavenexa/ui";
import { ErrorState, SectionCard, formatBytes, formatDate, formatNumber } from "@/shared";
import { useUsage } from "@/features/foundation/billing/services/api";
import type { UsageMetric } from "@/features/foundation/billing/models/types";

const fmt = (m: UsageMetric, n: number) => (m.unit === "bytes" ? formatBytes(n) : formatNumber(n));

function Meter({ metric }: { metric: UsageMetric }) {
  const pct = metric.percent ?? 0;
  const tone = metric.exceeded ? "bg-destructive" : pct >= 80 ? "bg-warning" : "bg-primary";
  return (
    <div className="grid gap-2 rounded-xl border border-border p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{metric.label}</span>
        {metric.exceeded ? (
          <Badge variant="destructive" size="sm">
            Over limit
          </Badge>
        ) : metric.limit !== null && pct >= 80 ? (
          <Badge variant="warning" size="sm">
            {Math.round(pct)}%
          </Badge>
        ) : null}
      </div>
      <p className="text-sm tabular-nums">
        <span className="text-lg font-bold">{fmt(metric, metric.used)}</span>
        <span className="text-muted-foreground"> / {metric.limit === null ? "Unlimited" : fmt(metric, metric.limit)}</span>
      </p>
      <Progress
        value={metric.limit === null ? 0 : pct}
        indicatorClassName={tone}
        aria-label={`${metric.label} used`}
        className={cn(metric.limit === null && "opacity-40")}
      />
    </div>
  );
}

/** Usage this month against the plan's limits. */
export function UsageMeters() {
  const { data, isLoading, error, refetch } = useUsage();
  return (
    <SectionCard
      title="Usage"
      description={data ? `${data.planName} plan limits · ${formatDate(data.periodStart)} – ${formatDate(new Date(new Date(data.periodEnd).getTime() - 1))}` : "Usage this month against your plan's limits"}
    >
      {isLoading ? (
        <div className="grid gap-3 @xl/workspace:grid-cols-2 @4xl/workspace:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      ) : error || !data ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : (
        <div className="grid gap-3 @xl/workspace:grid-cols-2 @4xl/workspace:grid-cols-3">
          {data.metrics.map((m) => (
            <Meter key={m.key} metric={m} />
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">Seats and storage show what is in use now; other metrics reset at the start of each month.</p>
    </SectionCard>
  );
}
