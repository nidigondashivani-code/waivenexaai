import * as React from "react";
import { Alert, Button, FormField, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Skeleton, Textarea } from "@wavenexa/ui";
import { Send, Webhook as WebhookIcon } from "lucide-react";
import { Link } from "@/shared/controllers/router";
import { EmptyCard, ErrorState, SectionCard, StatusBadge, useCan } from "@/shared";
import { useWebhookMutations, useWebhooks } from "@/features/developer/webhooks/services/api";
import { DeliveryInspector } from "@/features/developer/webhooks/views/components/delivery-log";
import { SignatureSnippet } from "@/features/developer/webhooks/views/components/signature-snippet";
import type { WebhookDeliveryDetail } from "@/features/developer/webhooks/models/types";

/** Webhook test console: send a signed `webhook.test` event (optionally with custom data) and inspect the exchange. */
export function WebhookTestingTab() {
  const canRead = useCan("webhook:read");
  const canSend = useCan("webhook:update");
  const { data, isLoading, error, refetch } = useWebhooks({ page: 1, pageSize: 100, sort: "createdAt", order: "desc" }, canRead);
  const { test } = useWebhookMutations();
  const [webhookId, setWebhookId] = React.useState<string>("");
  const [json, setJson] = React.useState('{\n  "note": "Hello from the developer console"\n}');
  const [result, setResult] = React.useState<WebhookDeliveryDetail | null>(null);

  const parsed = React.useMemo((): { ok: true; value: Record<string, unknown> | undefined } | { ok: false; error: string } => {
    if (!json.trim()) return { ok: true, value: undefined };
    try {
      const v = JSON.parse(json) as unknown;
      if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false, error: "Enter a JSON object, e.g. { \"key\": \"value\" }" };
      return { ok: true, value: v as Record<string, unknown> };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }, [json]);

  React.useEffect(() => {
    if (!webhookId && data?.items[0]) setWebhookId(data.items[0].id);
  }, [data, webhookId]);

  if (!canRead) {
    return <ErrorState error={{ status: 403 }} />;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <SectionCard title="Send a test event" description="Delivers a signed webhook.test event to one endpoint right now, without retries.">
        {isLoading ? (
          <Skeleton className="h-40" />
        ) : error ? (
          <ErrorState error={error} onRetry={() => refetch()} />
        ) : !data?.items.length ? (
          <EmptyCard
            icon={<WebhookIcon />}
            title="No webhook endpoints"
            description="Add an endpoint first, then come back to test it."
            action={
              <Button asChild size="sm">
                <Link href="/dashboard/webhooks?action=create">Add endpoint</Link>
              </Button>
            }
          />
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!parsed.ok || !webhookId) return;
              test.mutate({ id: webhookId, data: parsed.value }, { onSuccess: setResult });
            }}
          >
            <FormField label="Endpoint" htmlFor="wh-test-endpoint" required>
              <Select value={webhookId} onValueChange={setWebhookId}>
                <SelectTrigger id="wh-test-endpoint">
                  <SelectValue placeholder="Choose an endpoint" />
                </SelectTrigger>
                <SelectContent>
                  {data.items.map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-mono text-xs">{w.url}</span>
                        <StatusBadge status={w.status} />
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Custom data (JSON)" htmlFor="wh-test-data" description="Merged into the event's data object." error={parsed.ok ? undefined : parsed.error}>
              <Textarea id="wh-test-data" rows={7} className="font-mono text-xs" value={json} onChange={(e) => setJson(e.target.value)} aria-invalid={!parsed.ok || undefined} spellCheck={false} />
            </FormField>
            {!canSend && <Alert variant="warning">Sending test events requires the webhook:update permission.</Alert>}
            <Button type="submit" leftIcon={<Send />} loading={test.isPending} disabled={!canSend || !parsed.ok || !webhookId} className="w-fit">
              Send test event
            </Button>
          </form>
        )}
      </SectionCard>

      <SectionCard title="Result" description={result ? undefined : "The request we sent and your endpoint's response appear here."}>
        {result ? <DeliveryInspector delivery={result} /> : <p className="py-10 text-center text-sm text-muted-foreground">Nothing sent yet.</p>}
      </SectionCard>

      <SectionCard title="Verify signatures" className="lg:col-span-2">
        <SignatureSnippet />
      </SectionCard>
    </div>
  );
}
