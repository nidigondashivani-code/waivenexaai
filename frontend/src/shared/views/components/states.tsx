import { errorTitle } from "@/services/api/recovery";
import * as React from "react";
import { Button, Card, EmptyState, Skeleton, cn } from "@wavenexa/ui";
import { AlertTriangle, Lock, RefreshCw } from "lucide-react";
import { ApiError } from "@/services/api/client";

/** Friendly error panel for failed queries, with the request id for support. */
export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const api = error instanceof ApiError ? error : null;
  const forbidden = (api?.status ?? (error as { status?: number } | null)?.status) === 403;
  return (
    <div role="alert" className={cn("flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border p-10 text-center", className)}>
      <div className={cn("grid size-12 place-items-center rounded-xl", forbidden ? "bg-warning/15 text-warning-700" : "bg-destructive/10 text-destructive")}>
        {forbidden ? <Lock className="size-5" aria-hidden /> : <AlertTriangle className="size-5" aria-hidden />}
      </div>
      <div className="space-y-1">
        <p className="font-bold">{forbidden ? "You don't have access to this" : errorTitle(error)}</p>
        <p className="max-w-md text-sm text-muted-foreground">
          {forbidden ? "Ask an organization admin for the permission you need." : (api?.message ?? "We couldn't load this. Please try again.")}
        </p>
        {api?.requestId && <p className="font-mono text-2xs text-muted-foreground">Request ID: {api.requestId}</p>}
      </div>
      {onRetry && !forbidden && api?.status !== 402 && (
        <Button variant="outline" size="sm" leftIcon={<RefreshCw />} onClick={onRetry}>
          Try Again
        </Button>
      )}
    </div>
  );
}

/** Card-wrapped empty state for first-run screens. */
export function EmptyCard(props: React.ComponentProps<typeof EmptyState>) {
  return (
    <Card padding="lg">
      <EmptyState {...props} className={cn("border-0", props.className)} />
    </Card>
  );
}

/** Skeleton matching a page of stacked cards. */
export function PageSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div className="grid gap-6" aria-busy="true" aria-label="Loading">
      {Array.from({ length: cards }, (_, i) => (
        <Card key={i}>
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-4 w-full max-w-lg" />
          <Skeleton className="h-24 w-full" />
        </Card>
      ))}
    </div>
  );
}

/** Skeleton for a grid of widget cards. */
export function WidgetGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true">
      {Array.from({ length: count }, (_, i) => (
        <Card key={i} padding="sm">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-7 w-20" />
          <Skeleton className="h-3 w-32" />
        </Card>
      ))}
    </div>
  );
}
