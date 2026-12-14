"use client";

import * as React from "react";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@wavenexa/ui-components";
import { KeyRound, Pencil, Send } from "lucide-react";
import { CodeValue, ErrorState, KeyValue, StatWidget, StatusBadge, TimeAgo, formatDateTime, humanize, useCan } from "../../shared";
import { useWebhook, useWebhookMutations } from "../api";
import type { Webhook, WebhookDeliveryDetail } from "../types";
import { DeliveryInspector, DeliveryLog } from "./delivery-log";
import { SignatureSnippet } from "./signature-snippet";

/** Runs a test send and shows the full result (used by the detail sheet and the developer console). */
export function useTestSend() {
  const { test } = useWebhookMutations();
  const [result, setResult] = React.useState<WebhookDeliveryDetail | null>(null);
  const send = (id: string, data?: Record<string, unknown>) => test.mutate({ id, data }, { onSuccess: setResult });
  const dialog = (
    <Dialog open={!!result} onOpenChange={(o) => !o && setResult(null)}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{result?.status === "SUCCEEDED" ? "Test event delivered" : "Test event failed"}</DialogTitle>
          <DialogDescription className="break-all">{result?.webhookUrl}</DialogDescription>
        </DialogHeader>
        {result && <DeliveryInspector delivery={result} />}
      </DialogContent>
    </Dialog>
  );
  return { send, pending: test.isPending, dialog };
}

export interface WebhookDetailSheetProps {
  id: string | null;
  onClose: () => void;
  onEdit: (w: Webhook) => void;
  onRotate: (w: Webhook) => void;
}

/** Endpoint overview, 30-day stats, delivery log and signature verification guide. */
export function WebhookDetailSheet({ id, onClose, onEdit, onRotate }: WebhookDetailSheetProps) {
  const { data, isLoading, error, refetch } = useWebhook(id);
  const canUpdate = useCan("webhook:update");
  const tester = useTestSend();

  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-3xl">
        <SheetHeader className="border-b border-border">
          <SheetTitle className="flex min-w-0 items-center gap-2">
            <span className="truncate">{data?.url ?? "Webhook"}</span>
            {data && <StatusBadge status={data.status} />}
          </SheetTitle>
          <SheetDescription>{data?.description || "Webhook endpoint"}</SheetDescription>
        </SheetHeader>
        <div className="grid flex-1 content-start gap-5 overflow-y-auto p-5 scrollbar-thin">
          {isLoading ? (
            <div className="grid gap-3">
              <Skeleton className="h-24" />
              <Skeleton className="h-64" />
            </div>
          ) : error ? (
            <ErrorState error={error} onRetry={() => refetch()} />
          ) : data ? (
            <>
              {canUpdate && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" leftIcon={<Send />} loading={tester.pending} onClick={() => tester.send(data.id)}>
                    Send test event
                  </Button>
                  <Button size="sm" variant="outline" leftIcon={<Pencil />} onClick={() => onEdit(data)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="outline" leftIcon={<KeyRound />} onClick={() => onRotate(data)}>
                    Rotate secret
                  </Button>
                </div>
              )}
              <Tabs defaultValue="overview" variant="underline">
                <TabsList>
                  <TabsTrigger value="overview">Overview</TabsTrigger>
                  <TabsTrigger value="deliveries">Deliveries</TabsTrigger>
                  <TabsTrigger value="verify">Verify signatures</TabsTrigger>
                </TabsList>
                <TabsContent value="overview" className="grid gap-5">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <StatWidget label="Succeeded" value={data.stats.succeeded} tone="success" hint={`Last ${data.stats.windowDays} days`} />
                    <StatWidget label="Failed" value={data.stats.failed} tone={data.stats.failed ? "danger" : "neutral"} />
                    <StatWidget label="Retrying" value={data.stats.retrying} tone={data.stats.retrying ? "warning" : "neutral"} />
                    <StatWidget label="Failure streak" value={data.consecutiveFailures} tone={data.consecutiveFailures ? "warning" : "neutral"} />
                  </div>
                  <KeyValue
                    items={[
                      { label: "Signing secret", value: <CodeValue value={`${data.secretPrefix}…`} /> },
                      { label: "Retry policy", value: `${data.maxAttempts} attempts, ${humanize(data.backoff).toLowerCase()} backoff from ${data.backoffBaseSeconds}s` },
                      { label: "Timeout", value: `${data.timeoutMs} ms` },
                      { label: "Last delivery", value: <TimeAgo value={data.lastDeliveryAt} /> },
                      { label: "Last success", value: <TimeAgo value={data.lastSuccessAt} /> },
                      { label: "Created", value: formatDateTime(data.createdAt) },
                      {
                        label: "Custom headers",
                        value: Object.keys(data.headers).length ? (
                          <ul className="grid gap-0.5 font-mono text-xs">
                            {Object.entries(data.headers).map(([k, v]) => (
                              <li key={k}>
                                {k}: {v}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          "None"
                        ),
                      },
                    ]}
                  />
                  <section aria-labelledby="wh-events" className="grid gap-2">
                    <h3 id="wh-events" className="text-sm font-semibold">
                      Events
                    </h3>
                    {data.events.includes("*") ? (
                      <Badge variant="soft">All events</Badge>
                    ) : (
                      <ul className="flex flex-wrap gap-1.5">
                        {data.events.map((e) => (
                          <li key={e}>
                            <Badge variant="secondary" size="sm" className="font-mono">
                              {e}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </TabsContent>
                <TabsContent value="deliveries">
                  <DeliveryLog webhookId={data.id} />
                </TabsContent>
                <TabsContent value="verify">
                  <SignatureSnippet />
                </TabsContent>
              </Tabs>
            </>
          ) : null}
        </div>
        {tester.dialog}
      </SheetContent>
    </Sheet>
  );
}
