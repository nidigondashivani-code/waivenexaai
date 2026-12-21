import * as React from "react";
import { Card, cn } from "@wavenexa/ui";

export interface UsagePoint {
  period: string;
  credits: number;
  requests?: number;
}

export function UsageChart({ title = "Credit Usage Trend", series, className }: { title?: string; series: UsagePoint[]; className?: string }) {
  const max = Math.max(1, ...series.map((s) => s.credits));

  return (
    <Card className={cn("p-5", className)}>
      <h3 className="text-sm font-bold">{title}</h3>
      {series.length === 0 ? (
        <p className="mt-4 text-xs text-muted-foreground">No usage recorded yet.</p>
      ) : (
        <div className="mt-4 flex h-32 items-end gap-1.5">
          {series.slice(-14).map((point) => {
            const height = Math.max(4, Math.round((point.credits / max) * 100));
            return (
              <div key={point.period} className="group flex flex-1 flex-col items-center gap-1" title={`${point.period}: ${point.credits} credits`}>
                <div className="w-full rounded-t-md bg-primary/80 transition-colors group-hover:bg-primary" style={{ height: `${height}%` }} />
                <span className="hidden text-[10px] text-muted-foreground sm:block">{point.period.slice(-2)}</span>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
