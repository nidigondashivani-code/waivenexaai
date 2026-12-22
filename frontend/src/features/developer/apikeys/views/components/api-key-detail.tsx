import * as React from "react";
import { dynamic } from "@/shared/controllers/router";
import { Badge, Button, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, Skeleton } from "@wavenexa/ui";
import { ChartSkeleton } from "@/shared/views/components/lazy";
import { Ban, Pencil, RefreshCw } from "lucide-react";
import { CodeValue, ErrorState, KeyValue, StatusBadge, StatWidget, TimeAgo, UserCell, formatDate, formatDateTime, formatNumber, useCan } from "@/shared";
import { useApiKey, useApiKeyUsage } from "@/features/developer/apikeys/services/api";
import type { ApiKey, ApiRequestRow } from "@/features/developer/apikeys/models/types";
import { ScopeBadges } from "./scope-picker";

// Recharts is client-only and heavy: the usage chart loads in its own chunk behind a same-size skeleton.
const UsageChart = dynamic(() => import("./usage-chart").then((m) => m.UsageChart), {
  ssr: false,
  loading: () => <ChartSkeleton className="h-48" label="Loading usage chart" />,
});

const statusTone = (code: number) => (code >= 500 ? "destructive" : code >= 400 ? "warning" : code >= 300 ? "info" : "success");

/** Compact table of recent API requests (method, path, status, latency, time). */
export function RequestList({ rows, empty = "No requests yet." }: { rows: ApiRequestRow[]; empty?: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y divide-border rounded-xl border border-border text-sm">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3 py-2 sm:flex-nowrap sm:gap-3">
          <Badge variant="outline" size="sm" className="w-14 shrink-0 justify-center font-mono">
            {r.method}
          </Badge>
          <span className="min-w-0 flex-1 truncate font-mono text-xs" title={r.path}>
            {r.path}
          </span>
          <Badge variant={statusTone(r.statusCode)} size="sm" className="shrink-0 tabular-nums">
            {r.statusCode}
          </Badge>
          <span className="hidden w-14 shrink-0 text-right text-xs tabular-nums text-muted-foreground sm:inline">{r.durationMs} ms</span>
          <TimeAgo value={r.createdAt} className="shrink-0 text-right text-xs text-muted-foreground sm:w-24" />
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
          <SheetTitle className="flex flex-wrap items-center gap-2">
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
                    <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-3">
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
