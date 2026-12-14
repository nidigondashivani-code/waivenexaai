"use client";

import * as React from "react";
import { Badge, Button, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, Skeleton, cn } from "@wavenexa/ui-components";
import type { ChartConfig } from "@wavenexa/ui-components/charts";
import { Activity, Ban, Pencil, RefreshCw } from "lucide-react";
import { BarChart, CodeValue, ErrorState, KeyValue, StatusBadge, StatWidget, TimeAgo, UserCell, formatDate, formatDateTime, formatNumber, useCan } from "../../shared";
import { useApiKey, useApiKeyUsage } from "../api";
import type { ApiKey, ApiKeyUsage, ApiRequestRow } from "../types";
import { ScopeBadges } from "./scope-picker";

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

const statusTone = (code: number) => (code >= 500 ? "destructive" : code >= 400 ? "warning" : code >= 300 ? "info" : "success");

/** Compact table of recent API requests (method, path, status, latency, time). */
export function RequestList({ rows, empty = "No requests yet." }: { rows: ApiRequestRow[]; empty?: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y divide-border rounded-xl border border-border text-sm">
      {rows.map((r) => (
        <li key={r.id} className="flex items-center gap-3 px-3 py-2">
          <Badge variant="outline" size="sm" className="w-14 justify-center font-mono">
            {r.method}
          </Badge>
          <span className="min-w-0 flex-1 truncate font-mono text-xs" title={r.path}>
            {r.path}
          </span>
          <Badge variant={statusTone(r.statusCode)} size="sm" className="tabular-nums">
            {r.statusCode}
          </Badge>
          <span className="hidden w-14 text-right text-xs tabular-nums text-muted-foreground sm:inline">{r.durationMs} ms</span>
          <TimeAgo value={r.createdAt} className="w-24 text-right text-xs text-muted-foreground" />
        </li>
      ))}
    </ul>
  );
}

export interface ApiKeyDetailSheetProps {
  id: string | null;
  onClose: () => void;
  onEdit: (k: ApiKey) => void;
  onRegenerate: (k: ApiKey) => void;
  onRevoke: (k: ApiKey) => void;
}

/** Key details, scopes, 30-day usage chart and recent requests. */
export function ApiKeyDetailSheet({ id, onClose, onEdit, onRegenerate, onRevoke }: ApiKeyDetailSheetProps) {
  const { data, isLoading, error, refetch } = useApiKey(id);
  const usage = useApiKeyUsage(id);
  const canUpdate = useCan("apikey:update");
  const canCreate = useCan("apikey:create");
  const canDelete = useCan("apikey:delete");
  const revoked = data?.status === "REVOKED";

  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-2xl">
        <SheetHeader className="border-b border-border">
          <SheetTitle className="flex items-center gap-2">
            {data?.name ?? "API key"}
            {data && <StatusBadge status={data.status} />}
          </SheetTitle>
          <SheetDescription>{data?.description || "Organization API key"}</SheetDescription>
        </SheetHeader>
        <div className="grid flex-1 content-start gap-6 overflow-y-auto p-5 scrollbar-thin">
          {isLoading ? (
            <div className="grid gap-3">
              <Skeleton className="h-24" />
              <Skeleton className="h-48" />
            </div>
          ) : error ? (
            <ErrorState error={error} onRetry={() => refetch()} />
          ) : data ? (
            <>
              {!revoked && (canUpdate || canCreate || canDelete) && (
                <div className="flex flex-wrap gap-2">
                  {canUpdate && (
                    <Button size="sm" variant="outline" leftIcon={<Pencil />} onClick={() => onEdit(data)}>
                      Edit
                    </Button>
                  )}
                  {canCreate && (
                    <Button size="sm" variant="outline" leftIcon={<RefreshCw />} onClick={() => onRegenerate(data)}>
                      Regenerate
                    </Button>
                  )}
                  {canDelete && (
                    <Button size="sm" variant="ghost" className="text-destructive" leftIcon={<Ban />} onClick={() => onRevoke(data)}>
                      Deactivate
                    </Button>
                  )}
                </div>
              )}
              <KeyValue
                items={[
                  { label: "Key", value: <CodeValue value={`${data.prefix}…`} /> },
                  { label: "Created by", value: <UserCell user={data.createdBy} /> },
                  { label: "Created", value: formatDateTime(data.createdAt) },
                  { label: "Expires", value: data.expiresAt ? formatDate(data.expiresAt) : "Never" },
                  { label: "Last used", value: <TimeAgo value={data.lastUsedAt} /> },
                  { label: "Last IP", value: data.lastUsedIp ? <span className="font-mono text-xs">{data.lastUsedIp}</span> : "—" },
                  ...(data.revokedAt ? [{ label: "Deactivated", value: formatDateTime(data.revokedAt) }] : []),
                ]}
              />
              <section aria-labelledby="key-scopes" className="grid gap-2">
                <h3 id="key-scopes" className="text-sm font-semibold">
                  Scopes ({data.scopes.length})
                </h3>
                <ScopeBadges scopes={data.scopes} max={40} />
              </section>
              <section aria-labelledby="key-usage" className="grid gap-3">
                <h3 id="key-usage" className="text-sm font-semibold">
                  Usage, last 30 days
                </h3>
                {usage.isLoading ? (
                  <Skeleton className="h-48" />
                ) : usage.error ? (
                  <ErrorState error={usage.error} onRetry={() => usage.refetch()} />
                ) : usage.data ? (
                  <>
                    <div className="grid grid-cols-3 gap-3">
                      <StatWidget label="Requests" value={formatNumber(usage.data.totals.requests)} />
                      <StatWidget label="Errors" value={formatNumber(usage.data.totals.errors)} tone={usage.data.totals.errors ? "danger" : "neutral"} />
                      <StatWidget label="Error rate" value={`${(usage.data.totals.errorRate * 100).toFixed(1)}%`} hint={`${formatNumber(usage.data.totals.allTime)} all time`} />
                    </div>
                    <UsageChart usage={usage.data} />
                    <h3 className="text-sm font-semibold">Recent requests</h3>
                    <RequestList rows={usage.data.recent} />
                  </>
                ) : null}
              </section>
            </>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
