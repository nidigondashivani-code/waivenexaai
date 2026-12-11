import * as React from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "../lib/utils";
import { Card } from "./card";
import { IconTile } from "./icon";

export interface StatCardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "children"> {
  label: React.ReactNode;
  value: React.ReactNode;
  icon?: React.ReactNode;
  /** Percentage change; its sign decides the color. */
  delta?: number;
  deltaLabel?: React.ReactNode;
  /** Invert colors when a decrease is good (e.g. churn). */
  invertDelta?: boolean;
  /** Slot for a sparkline or mini chart. */
  chart?: React.ReactNode;
}

export function StatCard({ label, value, icon, delta, deltaLabel, invertDelta, chart, className, ...props }: StatCardProps) {
  const positive = delta !== undefined && (invertDelta ? delta < 0 : delta >= 0);
  return (
    <Card padding="md" className={cn("gap-4", className)} {...props}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          {icon && <IconTile size="sm">{icon}</IconTile>}
          <span className="text-sm font-medium text-muted-foreground">{label}</span>
        </div>
        {delta !== undefined && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono text-2xs font-medium",
              positive ? "bg-success/12 text-success-700 dark:text-success" : "bg-destructive/12 text-danger-700 dark:text-destructive",
            )}
          >
            {delta >= 0 ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
            {Math.abs(delta).toFixed(1)}%
          </span>
        )}
      </div>
      <div className="flex items-end justify-between gap-4">
        <div>
          <div className="text-3xl font-extrabold tracking-tight tabular-nums">{value}</div>
          {deltaLabel && <div className="mt-1 text-xs text-muted-foreground">{deltaLabel}</div>}
        </div>
        {chart && <div className="h-10 w-24 shrink-0">{chart}</div>}
      </div>
    </Card>
  );
}
