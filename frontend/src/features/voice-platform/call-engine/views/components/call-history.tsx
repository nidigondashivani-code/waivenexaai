import * as React from "react";
import { Badge, Button, Input, Label } from "@wavenexa/ui";
import { ArrowRightLeft, Eye, PhoneOff, RotateCcw, X } from "lucide-react";
import { DataTable, EmptyCard, TimeAgo, useCan, useListState, type DataTableColumn, type RowAction } from "@/shared";
import { CallStatusBadge, SentimentBadge, formatCurrency, formatDuration, useAgentOptions, type VoiceCall } from "@/features/voice-platform/shared";
import { useCallMutations, useCalls } from "@/features/voice-platform/call-engine/services/api";
import { CALL_STATUS_OPTIONS, CustomerCell, SENTIMENT_OPTIONS } from "./parts";

/** Call history: server-side filters (status, direction, agent, sentiment, date range), sort and pagination. */
export function CallHistory({ onOpen, onTransfer }: { onOpen: (id: string) => void; onTransfer: (id: string, customer: string) => void }) {
  const list = useListState({ sort: "startedAt", order: "desc", pageSize: 25 });
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const rangeInvalid = !!from && !!to && from > to;
  const query = rangeInvalid ? list.query : { ...list.query, from: from || undefined, to: to || undefined };
  const { data, isLoading, isFetching, error, refetch } = useCalls(query);
  const agents = useAgentOptions();
  const { end, retry } = useCallMutations();
  const canCall = useCan("voice:create");

  const columns: DataTableColumn<VoiceCall>[] = [
    { id: "customer", header: "Customer", cell: (c) => <CustomerCell name={c.customer.name} phone={c.customer.phone} direction={c.direction} />, className: "max-w-56" },
    { id: "agent", header: "Agent", cell: (c) => <span className="text-sm">{c.agent?.name ?? "—"}</span>, hideOnMobile: true },
    { id: "status", header: "Status", cell: (c) => <CallStatusBadge status={c.status} /> },
    {
      id: "startedAt",
      header: "Started",
      sortField: "startedAt",
      cell: (c) => <TimeAgo value={c.startedAt ?? c.queuedAt ?? c.scheduledAt} className="whitespace-nowrap text-sm" fallback="—" />,
      hideOnMobile: true,
    },
    { id: "durationSec", header: "Duration", sortField: "durationSec", cell: (c) => <span className="font-mono text-sm tabular-nums">{formatDuration(c.durationSec)}</span> },
    { id: "sentiment", header: "Sentiment", cell: (c) => <SentimentBadge sentiment={c.sentiment} />, hideOnMobile: true },
    { id: "cost", header: "Cost", sortField: "cost", cell: (c) => <span className="text-sm tabular-nums text-muted-foreground">{c.cost ? formatCurrency(c.cost, 3) : "—"}</span>, hideOnMobile: true },
  ];

  const rowActions: RowAction<VoiceCall>[] = [
    { label: "View details", icon: <Eye />, onSelect: (c) => onOpen(c.id) },
    { label: "Transfer", icon: <ArrowRightLeft />, onSelect: (c) => onTransfer(c.id, c.customer.name), hidden: (c) => !canCall || !["IN_PROGRESS", "RINGING", "QUEUED"].includes(c.status) },
    { label: "End call", icon: <PhoneOff />, onSelect: (c) => end.mutate(c.id), hidden: (c) => !canCall || !["IN_PROGRESS", "RINGING", "QUEUED", "SCHEDULED"].includes(c.status), destructive: true },
    { label: "Retry", icon: <RotateCcw />, onSelect: (c) => retry.mutate(c.id), hidden: (c) => !canCall || !["MISSED", "FAILED"].includes(c.status) },
  ];

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end gap-2" role="group" aria-label="Date range">
        <div className="grid gap-1">
          <Label htmlFor="calls-from" className="text-xs text-muted-foreground">
            From
          </Label>
          <Input id="calls-from" type="date" size="sm" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="w-40" invalid={rangeInvalid} />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="calls-to" className="text-xs text-muted-foreground">
            To
          </Label>
          <Input id="calls-to" type="date" size="sm" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="w-40" invalid={rangeInvalid} />
        </div>
        {(from || to) && (
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<X />}
            onClick={() => {
              setFrom("");
              setTo("");
            }}
          >
            Clear dates
          </Button>
        )}
        {rangeInvalid && (
          <Badge variant="destructive" size="sm">
            Start date is after end date
          </Badge>
        )}
      </div>
      <DataTable
        label="Call history"
        columns={columns}
        rows={data?.items}
        total={data?.total}
        pageCount={data?.pageCount}
        getRowId={(c) => c.id}
        state={list.state}
        onStateChange={list.set}
        onSort={list.toggleSort}
        loading={isLoading}
        fetching={isFetching}
        error={error}
        onRetry={() => refetch()}
        searchPlaceholder="Search customer, number or outcome…"
        filters={[
          { id: "status", label: "Status", options: CALL_STATUS_OPTIONS },
          { id: "direction", label: "Direction", options: [{ value: "inbound", label: "Inbound" }, { value: "outbound", label: "Outbound" }] },
          { id: "agentId", label: "Agent", options: (agents.data ?? []).map((a) => ({ value: a.id, label: a.name })) },
          { id: "sentiment", label: "Sentiment", options: SENTIMENT_OPTIONS },
        ]}
        rowActions={rowActions}
        onRowClick={(c) => onOpen(c.id)}
        emptyState={<EmptyCard title="No calls yet" description="Simulate an inbound call or place an outbound call to get started." />}
      />
    </div>
  );
}
