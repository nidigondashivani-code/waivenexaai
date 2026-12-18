import * as React from "react";
import { Badge, Button } from "@wavenexa/ui";
import { ScrollText, X } from "lucide-react";
import { DataTable, TimeAgo, useListState, type DataTableColumn } from "@/shared";
import { useApiLogs } from "@/features/developer/services/api";
import type { ApiLogRow } from "@/features/developer/models/types";

const FILTERS = [
  { id: "method", label: "Method", options: ["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => ({ value: m, label: m })) },
  {
    id: "statusClass",
    label: "Status",
    options: [
      { value: "2xx", label: "2xx Success" },
      { value: "3xx", label: "3xx Redirect" },
      { value: "4xx", label: "4xx Client error" },
      { value: "5xx", label: "5xx Server error" },
    ],
  },
];

const statusTone = (code: number) => (code >= 500 ? "destructive" : code >= 400 ? "warning" : code >= 300 ? "info" : "success");

/** Requests made with API keys and access tokens, with method / status / key / path filters. */
export function LogsTab() {
  const list = useListState({ pageSize: 25 });
  const [keyFilter, setKeyFilter] = React.useState<{ id: string; name: string } | null>(null);
  const query = React.useMemo(() => ({ ...list.query, apiKeyId: keyFilter?.id }), [list.query, keyFilter]);
  const { data, isLoading, isFetching, error, refetch } = useApiLogs(query);

  const columns: DataTableColumn<ApiLogRow>[] = [
    {
      id: "request",
      header: "Request",
      cell: (r) => (
        <div className="flex min-w-0 items-center gap-2">
          <Badge variant="outline" size="sm" className="w-14 shrink-0 justify-center font-mono">
            {r.method}
          </Badge>
          <span className="min-w-0 truncate font-mono text-xs" title={r.path}>
            {r.path}
          </span>
        </div>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (r) => (
        <Badge variant={statusTone(r.statusCode)} size="sm" className="tabular-nums">
          {r.statusCode}
        </Badge>
      ),
    },
    { id: "duration", header: "Latency", cell: (r) => `${r.durationMs} ms`, className: "tabular-nums", hideOnMobile: true },
    {
      id: "key",
      header: "Key",
      cell: (r) =>
        r.apiKey ? (
          <button
            type="button"
            className="max-w-48 truncate text-left text-sm font-medium text-primary hover:underline"
            onClick={() => {
              setKeyFilter({ id: r.apiKey!.id, name: r.apiKey!.name });
              list.set({ page: 1 });
            }}
            title={`Only show requests from ${r.apiKey.name}`}
          >
            {r.apiKey.name}
            <span className="ml-1 text-xs font-normal text-muted-foreground">{r.apiKey.kind === "PERSONAL" ? "token" : "key"}</span>
          </button>
        ) : (
          <span className="text-xs text-muted-foreground">Deleted key</span>
        ),
      hideOnMobile: true,
    },
    { id: "ip", header: "IP", cell: (r) => <span className="font-mono text-xs">{r.ip ?? "—"}</span>, hideOnMobile: true },
    { id: "createdAt", header: "Time", cell: (r) => <TimeAgo value={r.createdAt} /> },
  ];

  return (
    <div className="grid gap-3">
      {keyFilter && (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Key:</span>
          <Badge variant="soft" className="gap-1 pr-1">
            {keyFilter.name}
            <Button variant="ghost" size="icon-sm" className="size-5" aria-label="Clear key filter" onClick={() => setKeyFilter(null)}>
              <X className="size-3" />
            </Button>
          </Badge>
        </div>
      )}
      <DataTable
        label="API request log"
        columns={columns}
        rows={data?.items}
        total={data?.total}
        pageCount={data?.pageCount}
        getRowId={(r) => r.id}
        state={list.state}
        onStateChange={list.set}
        loading={isLoading}
        fetching={isFetching}
        error={error}
        onRetry={() => refetch()}
        searchPlaceholder="Filter by path"
        filters={FILTERS}
        density="compact"
        emptyState={
          <div className="grid justify-items-center gap-2 py-10 text-center">
            <ScrollText className="size-8 text-muted-foreground" aria-hidden />
            <p className="font-semibold">No API requests yet</p>
            <p className="max-w-sm text-sm text-muted-foreground">Requests made with API keys and access tokens show up here within seconds.</p>
          </div>
        }
      />
    </div>
  );
}
