import * as React from "react";
import { Alert, Button, Input, Switch } from "@wavenexa/ui";
import { Plus, X } from "lucide-react";
import { FormDrawer, type FieldConfig } from "@/shared";
import { ScopePicker } from "@/features/developer/apikeys/views/components/scope-picker";
import type { ScopeGroup } from "@/features/developer/apikeys/models/types";
import { useWebhookEvents, useWebhookMutations } from "@/features/developer/webhooks/services/api";
import { headersToRecord, recordToHeaders, webhookSchema, type WebhookInput } from "@/features/developer/webhooks/models/schemas";
import type { Webhook, WebhookEventCatalog } from "@/features/developer/webhooks/models/types";

/** Event catalog → grouped picker options (type as the key, description as the label). */
function toGroups(catalog: WebhookEventCatalog | undefined): ScopeGroup[] | undefined {
  return catalog?.groups.map((g) => ({
    module: g.group,
    scopes: g.events.map((e) => ({ key: e.type, name: e.description, description: e.type, module: g.group, custom: false })),
  }));
}

/** "All events" switch plus a domain-grouped multi-select of event types. */
export function EventPicker({ value, onChange, id, invalid }: { value: string[]; onChange: (v: string[]) => void; id?: string; invalid?: boolean }) {
  const { data, isLoading } = useWebhookEvents();
  const all = value.includes("*");
  const groups = React.useMemo(() => toGroups(data), [data]);
  return (
    <div className="grid gap-3">
      <label className="flex items-center justify-between gap-4 rounded-xl border border-border p-3.5">
        <span className="grid gap-0.5">
          <span className="text-sm font-semibold">All events</span>
          <span className="text-xs text-muted-foreground">Includes event types added in the future.</span>
        </span>
        <Switch checked={all} onCheckedChange={(on) => onChange(on ? ["*"] : [])} aria-label="Subscribe to all events" />
      </label>
      {!all && (
        <ScopePicker
          id={id}
          invalid={invalid}
          groups={groups}
          loading={isLoading}
          value={value}
          onChange={onChange}
          label="Events"
          searchPlaceholder="Search events"
          emptyText="No events available."
        />
      )}
    </div>
  );
}

type HeaderRow = { name: string; value: string };

/** Editable list of custom request headers. */
function HeadersEditor({ value, onChange, id }: { value: HeaderRow[]; onChange: (v: HeaderRow[]) => void; id: string }) {
  const set = (i: number, patch: Partial<HeaderRow>) => onChange(value.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div id={id} className="grid gap-2">
      {value.length === 0 && <p className="text-sm text-muted-foreground">No custom headers.</p>}
      {value.map((r, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input aria-label={`Header ${i + 1} name`} placeholder="X-Header-Name" value={r.name} onChange={(e) => set(i, { name: e.target.value })} className="font-mono text-xs" />
          <Input aria-label={`Header ${i + 1} value`} placeholder="value" value={r.value} onChange={(e) => set(i, { value: e.target.value })} className="font-mono text-xs" />
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove header ${r.name || i + 1}`} onClick={() => onChange(value.filter((_, j) => j !== i))}>
            <X />
          </Button>
        </div>
      ))}
      {value.length < 20 && (
        <Button type="button" variant="outline" size="sm" leftIcon={<Plus />} className="w-fit" onClick={() => onChange([...value, { name: "", value: "" }])}>
          Add header
        </Button>
      )}
    </div>
  );
}

const FIELDS: FieldConfig<WebhookInput>[] = [
  { name: "url", label: "Endpoint URL", type: "url", required: true, placeholder: "https://example.com/webhooks/waivenexa", wide: true, description: "Must be publicly reachable over https. Redirects are not followed." },
  { name: "description", label: "Description", type: "textarea", rows: 2, placeholder: "What receives these events", wide: true },
  {
    name: "events",
    label: "Events",
    type: "custom",
    required: true,
    wide: true,
    render: ({ value, onChange, id, invalid }) => <EventPicker id={id} invalid={invalid} value={(value as string[]) ?? []} onChange={onChange} />,
  },
  {
    name: "status",
    label: "Status",
    type: "select",
    options: [
      { value: "ACTIVE", label: "Active" },
      { value: "PAUSED", label: "Paused" },
      { value: "DISABLED", label: "Disabled" },
    ],
  },
  { name: "timeoutMs", label: "Timeout (ms)", type: "number", min: 1000, max: 30000, step: 500 },
  { name: "maxAttempts", label: "Max attempts", type: "number", min: 1, max: 20, description: "Including the first attempt." },
  {
    name: "backoff",
    label: "Retry backoff",
    type: "select",
    options: [
      { value: "EXPONENTIAL", label: "Exponential" },
      { value: "LINEAR", label: "Linear" },
      { value: "FIXED", label: "Fixed" },
    ],
  },
  { name: "backoffBaseSeconds", label: "Base delay (seconds)", type: "number", min: 5, max: 3600, wide: true, description: "Exponential doubles it after each failure, linear adds it, fixed keeps it." },
  {
    name: "headers",
    label: "Custom headers",
    type: "custom",
    wide: true,
    description: "Sent with every delivery. Stored in plain text: don't put secrets here, verify the signature instead.",
    render: ({ value, onChange, id }) => <HeadersEditor id={id} value={(value as HeaderRow[]) ?? []} onChange={onChange} />,
  },
];

/** Create (webhook = null) or edit an endpoint. Calls `onCreated` with the one-time signing secret. */
export function WebhookFormDrawer({
  open,
  onOpenChange,
  webhook,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  webhook: Webhook | null;
  onCreated: (secret: string, webhook: Webhook) => void;
}) {
  const { create, update } = useWebhookMutations();
  const editing = !!webhook;
  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? "Edit webhook" : "Add webhook endpoint"}
      description={editing ? webhook.url : "We'll POST signed JSON to this URL whenever a subscribed event happens."}
      intro={
        editing && webhook.status === "DISABLED" ? (
          <Alert variant="warning" title="This endpoint is disabled">
            {webhook.consecutiveFailures > 0 ? `It was turned off after ${webhook.consecutiveFailures} failed deliveries. ` : ""}Set the status to Active to resume deliveries.
          </Alert>
        ) : undefined
      }
      schema={webhookSchema}
      columns={2}
      resetKey={`${webhook?.id ?? "new"}-${open}`}
      defaultValues={{
        url: webhook?.url ?? "",
        description: webhook?.description ?? "",
        events: webhook?.events ?? [],
        status: webhook?.status ?? "ACTIVE",
        maxAttempts: webhook?.maxAttempts ?? 6,
        backoff: webhook?.backoff ?? "EXPONENTIAL",
        backoffBaseSeconds: webhook?.backoffBaseSeconds ?? 30,
        timeoutMs: webhook?.timeoutMs ?? 10000,
        headers: recordToHeaders(webhook?.headers),
      }}
      fields={FIELDS}
      submitLabel={editing ? "Save changes" : "Add endpoint"}
      onSubmit={async (v) => {
        const body = { ...v, description: v.description ?? null, headers: headersToRecord(v.headers) };
        if (editing) {
          await update.mutateAsync({ id: webhook.id, body });
        } else {
          const r = await create.mutateAsync(body);
          onCreated(r.secret, r.webhook);
        }
        onOpenChange(false);
      }}
    />
  );
}
