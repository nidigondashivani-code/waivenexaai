import * as React from "react";
import { Link } from "@/shared/controllers/router";
import { Button, Card, CardAction, CardDescription, CardHeader, CardTitle, IconTile, Skeleton, StaggerItem, cn } from "@wavenexa/ui";
import { AlertTriangle, ArrowUpRight, RefreshCw } from "lucide-react";

export interface WidgetState {
  loading: boolean;
  error: unknown;
  onRetry: () => void;
}

/** Compact inline error for a single widget. */
export function WidgetError({ onRetry, className }: { onRetry: () => void; className?: string }) {
  return (
    <div role="alert" className={cn("flex items-center gap-2 text-sm text-muted-foreground", className)}>
      <AlertTriangle className="size-4 shrink-0 text-destructive" aria-hidden />
      <span className="flex-1">This dashboard widget is unavailable.</span>
      <Button variant="ghost" size="xs" leftIcon={<RefreshCw />} onClick={onRetry}>
        Try Again
      </Button>
    </div>
  );
}

/** Small KPI tile: label, value, hint, optional meter and link. */
export function KpiWidget({
  label,
  icon,
  tone = "primary",
  value,
  hint,
  meter,
  href,
  state,
  className,
}: {
  label: string;
  icon: React.ReactNode;
  tone?: "primary" | "success" | "warning" | "destructive" | "info" | "neutral";
  value: React.ReactNode;
  hint?: React.ReactNode;
  /** 0–100; omit for no meter */
  meter?: number | null;
  href?: string;
  state: WidgetState;
  className?: string;
}) {
  const body = (
    <Card padding="sm" interactive={!!href && !state.loading} className={cn("group h-full gap-2", className)}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
        <IconTile size="xs" tone={tone}>
          {icon}
        </IconTile>
      </div>
      {state.loading ? (
        <>
          <Skeleton className="h-7 w-20" />
          <Skeleton className="h-3 w-32" />
        </>
      ) : state.error ? (
        <WidgetError onRetry={state.onRetry} />
      ) : (
        <>
          <div className="flex items-center gap-1 text-2xl font-extrabold tracking-tight tabular-nums">
            {value}
            {href && <ArrowUpRight className="size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />}
          </div>
          {meter !== undefined && meter !== null && <Meter value={meter} label={label} />}
          {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
        </>
      )}
    </Card>
  );
  return (
    <StaggerItem className="h-full">
      {href && !state.loading && !state.error ? (
        <Link href={href} className="block h-full rounded-2xl focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30">
          {body}
        </Link>
      ) : (
        body
      )}
    </StaggerItem>
  );
}

/** Larger widget with a title row (charts, lists). */
export function PanelWidget({
  title,
  description,
  href,
  hrefLabel = "View all",
  state,
  skeleton,
  className,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  href?: string;
  hrefLabel?: string;
  state: WidgetState;
  skeleton?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <StaggerItem className={cn("min-w-0", className)}>
      <Card className="h-full min-w-0">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
          {href && (
            <CardAction>
              <Button asChild variant="ghost" size="sm" rightIcon={<ArrowUpRight />}>
                <Link href={href}>{hrefLabel}</Link>
              </Button>
            </CardAction>
          )}
        </CardHeader>
        {state.loading ? (skeleton ?? <Skeleton className="h-48 w-full" />) : state.error ? <WidgetError onRetry={state.onRetry} className="py-8" /> : children}
      </Card>
    </StaggerItem>
  );
}

/** Thin progress meter; turns amber at 75 % and red at 90 %. */
export function Meter({ value, label, className }: { value: number; label: string; className?: string }) {
  const v = Math.max(0, Math.min(100, value));
  const color = v >= 90 ? "bg-destructive" : v >= 75 ? "bg-warning" : "bg-primary";
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full bg-muted", className)} role="progressbar" aria-label={`${label} used`} aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full transition-[width] duration-700", color)} style={{ width: `${Math.max(v, v > 0 ? 2 : 0)}%` }} />
    </div>
  );
}

export const percentOf = (used: number, limit: number | null | undefined) => (limit ? (used / limit) * 100 : null);
