import * as React from "react";
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@wavenexa/ui";
import { Eye, RotateCw, Send } from "lucide-react";
import { DataTable, ErrorState, KeyValue, StatusBadge, TimeAgo, formatDateTime, useCan, useListState, type DataTableColumn } from "@/shared";
import { useDeliveries, useDelivery, useWebhookMutations } from "@/features/developer/webhooks/services/api";
import type { WebhookDelivery, WebhookDeliveryDetail } from "@/features/developer/webhooks/models/types";
import { JsonViewer } from "./json-viewer";

const STATUS_FILTER = {
  id: "status",
  label: "Status",
  options: [
    { value: "SUCCEEDED", label: "Succeeded" },
    { value: "FAILED", label: "Failed" },
    { value: "RETRYING", label: "Retrying" },
    { value: "PENDING", label: "Pending" },
  ],
};

export const httpTone = (code: number | null) => (code === null ? "secondary" : code >= 500 ? "destructive" : code >= 400 ? "warning" : code >= 300 ? "info" : "success");

/** Request / response inspector for one delivery. */
export function DeliveryInspector({ delivery, onRedeliver, redelivering }: { delivery: WebhookDeliveryDetail; onRedeliver?: () => void; redelivering?: boolean }) {
  return (
    <div className="grid gap-5">
      <KeyValue
        items={[
          { label: "Status", value: <StatusBadge status={delivery.status} /> },
          { label: "Event", value: <span className="font-mono text-xs">{delivery.event}</span> },
          { label: "Event ID", value: <span className="font-mono text-xs">{delivery.eventId}</span> },
          { label: "Attempts", value: delivery.attempts },
          { label: "Response", value: delivery.responseStatus ? <Badge variant={httpTone(delivery.responseStatus)} size="sm">HTTP {delivery.responseStatus}</Badge> : "No response" },
          { label: "Duration", value: delivery.durationMs !== null ? `${delivery.durationMs} ms` : "—" },
          { label: "Created", value: formatDateTime(delivery.createdAt) },
          ...(delivery.nextAttemptAt ? [{ label: "Next attempt", value: <TimeAgo value={delivery.nextAttemptAt} /> }] : []),
        ]}
      />
      {delivery.error && (
        <Alert variant="destructive" title="Delivery error">
          {delivery.error}
        </Alert>
      )}
      <Tabs defaultValue="request" variant="underline">
        <TabsList>
          <TabsTrigger value="request">Request</TabsTrigger>
          <TabsTrigger value="response">Response</TabsTrigger>
        </TabsList>
        <TabsContent value="request" className="grid gap-3">
          <p className="break-all font-mono text-xs">
            <span className="font-semibold">{delivery.request.method}</span> {delivery.request.url}
          </p>
          <JsonViewer value={delivery.request.headers} label="request headers" maxHeight="max-h-48" />
          <JsonViewer value={delivery.payload} label="payload" />
        </TabsContent>
        <TabsContent value="response" className="grid gap-3">
          {delivery.responseStatus === null ? (
            <p className="text-sm text-muted-foreground">The endpoint did not respond.</p>
          ) : (
            <>
              <p className="text-sm">
                <Badge variant={httpTone(delivery.responseStatus)} size="sm">
                  HTTP {delivery.responseStatus}
                </Badge>{" "}
                <span className="text-muted-foreground">First 2 KB of the body:</span>
              </p>
              <JsonViewer value={delivery.responseBody ?? ""} label="response body" />
            </>
          )}
        </TabsContent>
      </Tabs>
      {onRedeliver && (
        <div className="flex justify-end">
          <Button variant="outline" leftIcon={<RotateCw />} loading={redelivering} onClick={onRedeliver}>
            Redeliver
          </Button>
        </div>
      )}
    </div>
  );
}

function DeliveryDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data, isLoading, error, refetch } = useDelivery(id);
  const { redeliver } = useWebhookMutations();
  const canUpdate = useCan("webhook:update");
  const [result, setResult] = React.useState<WebhookDeliveryDetail | null>(null);
  React.useEffect(() => setResult(null), [id]);
  const shown = result ?? data;

  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{result ? "Redelivery result" : "Delivery"}</DialogTitle>
          <DialogDescription className="break-all">{shown?.webhookUrl ?? ""}</DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <Skeleton className="h-64" />
        ) : error ? (
          <ErrorState error={error} onRetry={() => refetch()} />
        ) : shown ? (
          <DeliveryInspector
            delivery={shown}
            redelivering={redeliver.isPending}
            onRedeliver={canUpdate ? () => redeliver.mutate(shown, { onSuccess: (r) => setResult(r) }) : undefined}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Paginated delivery log (optionally for one endpoint) with status filter, detail and redeliver. */
export function DeliveryLog({ webhookId, showEndpoint = false }: { webhookId?: string; showEndpoint?: boolean }) {
  const list = useListState({ pageSize: 10 });
  const { data, isLoading, isFetching, error, refetch } = useDeliveries({ ...list.query, webhookId });
  const { redeliver } = useWebhookMutations();
  const canUpdate = useCan("webhook:update");
  const [openId, setOpenId] = React.useState<string | null>(null);

  const columns: DataTableColumn<WebhookDelivery>[] = [
    {
      id: "event",
      header: "Event",
      cell: (d) => (
        <div className="min-w-0">
          <p className="truncate font-mono text-xs font-semibold">{d.event}</p>
          {showEndpoint && <p className="max-w-64 truncate text-xs text-muted-foreground">{d.webhookUrl}</p>}
        </div>
      ),
    },
    { id: "status", header: "Status", cell: (d) => <StatusBadge status={d.status} /> },
    {
      id: "response",
      header: "Response",
      cell: (d) => (d.responseStatus ? <Badge variant={httpTone(d.responseStatus)} size="sm">{d.responseStatus}</Badge> : <span className="text-xs text-muted-foreground">{d.error ? "Error" : "—"}</span>),
    },
    { id: "attempts", header: "Attempts", cell: (d) => d.attempts, className: "tabular-nums", hideOnMobile: true },
    { id: "duration", header: "Duration", cell: (d) => (d.durationMs !== null ? `${d.durationMs} ms` : "—"), className: "tabular-nums", hideOnMobile: true },
    { id: "createdAt", header: "Time", cell: (d) => <TimeAgo value={d.createdAt} /> },
  ];

  return (
    <>
      <DataTable
        label="Webhook deliveries"
        columns={columns}
        rows={data?.items}
        total={data?.total}
        pageCount={data?.pageCount}
        getRowId={(d) => d.id}
        state={list.state}
        onStateChange={list.set}
        loading={isLoading}
        fetching={isFetching}
        error={error}
        onRetry={() => refetch()}
        searchPlaceholder="Filter by event"
        filters={[STATUS_FILTER]}
        density="compact"
        pageSizes={[10, 25, 50]}
        onRowClick={(d) => setOpenId(d.id)}
        rowActions={[
          { label: "Inspect", icon: <Eye />, onSelect: (d) => setOpenId(d.id) },
          { label: "Redeliver", icon: <RotateCw />, onSelect: (d) => redeliver.mutate(d, { onSuccess: (r) => setOpenId(r.id) }), hidden: () => !canUpdate },
        ]}
        emptyState={
          <div className="grid justify-items-center gap-2 py-8 text-center">
            <Send className="size-6 text-muted-foreground" aria-hidden />
            <p className="font-semibold">No deliveries yet</p>
            <p className="text-sm text-muted-foreground">Deliveries appear here when subscribed events happen or when you send a test.</p>
          </div>
        }
      />
      <DeliveryDialog id={openId} onClose={() => setOpenId(null)} />
    </>
  );
}
