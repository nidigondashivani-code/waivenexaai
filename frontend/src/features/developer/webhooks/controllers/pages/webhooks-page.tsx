import * as React from "react";
import { Badge, Button, Tabs, TabsContent, TabsList, TabsTrigger } from "@wavenexa/ui";
import { Eye, KeyRound, Pause, Pencil, Play, Plus, Send, Trash2, Webhook as WebhookIcon } from "lucide-react";
import { MountOnOpen } from "@/shared/views/components/lazy";
import { DataTable, PageShell, StatusBadge, TimeAgo, useActionParam, useCan, useConfirm, useIdParam, useListState, type DataTableColumn, lazyOverlay, lazySection } from "@/shared";
import type { RevealedSecret } from "@/features/developer/apikeys/views/components/secret-reveal-dialog";
import { useWebhookMutations, useWebhooks } from "@/features/developer/webhooks/services/api";
import type { Webhook } from "@/features/developer/webhooks/models/types";
import { useTestSend } from "@/features/developer/webhooks/views/components/use-test-send";

const DeliveryLog = lazySection(() => import("@/features/developer/webhooks/views/components/delivery-log").then((m) => m.DeliveryLog));
const WebhookFormDrawer = lazyOverlay(() => import("@/features/developer/webhooks/views/components/webhook-form").then((m) => m.WebhookFormDrawer), (p) => p.open);
const WebhookDetailSheet = lazyOverlay(() => import("@/features/developer/webhooks/views/components/webhook-detail").then((m) => m.WebhookDetailSheet), (p) => !!p.id);
const SecretRevealDialog = lazyOverlay(() => import("@/features/developer/apikeys/views/components/secret-reveal-dialog").then((m) => m.SecretRevealDialog), (p) => !!p.secret);

const STATUS_FILTER = {
  id: "status",
  label: "Status",
  options: [
    { value: "ACTIVE", label: "Active" },
    { value: "PAUSED", label: "Paused" },
    { value: "DISABLED", label: "Disabled" },
  ],
};

/**
 * Webhooks: endpoints table (search, status filter), create/edit drawer with grouped event picker,
 * one-time secret reveal, test sends, pause/resume, rotate, delete, detail drawer and the
 * organization-wide delivery log.
 */
export function WebhooksPage() {
  const list = useListState({ sort: "createdAt", order: "desc" });
  const { data, isLoading, isFetching, error, refetch } = useWebhooks(list.query);
  const m = useWebhookMutations();
  const confirm = useConfirm();
  const tester = useTestSend();
  const canCreate = useCan("webhook:create");
  const canUpdate = useCan("webhook:update");
  const canDelete = useCan("webhook:delete");
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Webhook | null>(null);
  const [secret, setSecret] = React.useState<RevealedSecret | null>(null);
  const [detailId, setDetailId] = useIdParam();

  const openCreate = React.useCallback(() => {
    setEditing(null);
    setFormOpen(true);
  }, []);
  const openEdit = (w: Webhook) => {
    setEditing(w);
    setFormOpen(true);
  };
  useActionParam("create", openCreate);

  const revealSecret = (title: string, value: string, url: string) =>
    setSecret({
      title,
      label: "Signing secret",
      value,
      description: (
        <>
          Use it to verify the <code className="font-mono">X-WaiveNexa-Signature</code> header of deliveries to <span className="break-all font-medium">{url}</span>.
        </>
      ),
    });

  const rotate = (w: Webhook) =>
    confirm({
      title: "Rotate the signing secret?",
      description: "Deliveries are signed with the new secret immediately. Update your receiver right away, or signature checks will fail.",
      confirmLabel: "Rotate secret",
      destructive: true,
      onConfirm: async () => {
        const r = await m.rotateSecret.mutateAsync(w);
        revealSecret("New signing secret", r.secret, r.webhook.url);
      },
    });
  const remove = (w: Webhook) =>
    confirm({
      title: "Delete this webhook?",
      description: (
        <>
          <span className="break-all font-medium">{w.url}</span> stops receiving events and its delivery log is deleted.
        </>
      ),
      confirmLabel: "Delete webhook",
      destructive: true,
      onConfirm: async () => {
        await m.remove.mutateAsync(w);
        if (detailId === w.id) setDetailId(null);
      },
    });
  const setStatus = (w: Webhook, status: Webhook["status"]) => m.update.mutate({ id: w.id, body: { status } });

  const columns: DataTableColumn<Webhook>[] = [
    {
      id: "url",
      header: "Endpoint",
      sortField: "url",
      cell: (w) => (
        <div className="min-w-0 max-w-md">
          <p className="truncate font-mono text-xs font-semibold" title={w.url}>
            {w.url}
          </p>
          {w.description && <p className="truncate text-xs text-muted-foreground">{w.description}</p>}
        </div>
      ),
    },
    { id: "status", header: "Status", cell: (w) => <StatusBadge status={w.status} /> },
    {
      id: "events",
      header: "Events",
      cell: (w) =>
        w.events.includes("*") ? (
          <Badge variant="soft" size="sm">
            All events
          </Badge>
        ) : (
          <span className="text-sm tabular-nums">{w.events.length}</span>
        ),
      hideOnMobile: true,
    },
    {
      id: "health",
      header: "Health",
      cell: (w) =>
        w.consecutiveFailures > 0 ? (
          <Badge variant="warning" size="sm">
            {w.consecutiveFailures} failing
          </Badge>
        ) : w.lastSuccessAt ? (
          <Badge variant="success" size="sm">
            Healthy
          </Badge>
        ) : (
          <span className="text-xs text-muted-foreground">No deliveries</span>
        ),
      hideOnMobile: true,
    },
    { id: "lastDeliveryAt", header: "Last delivery", sortField: "lastDeliveryAt", cell: (w) => <TimeAgo value={w.lastDeliveryAt} />, hideOnMobile: true },
  ];

  return (
    <PageShell
      title="Webhooks"
      description="Send platform events to your own systems in real time, signed so you can trust them."
      icon={<WebhookIcon />}
      permission="webhook:read"
      actions={
        canCreate && (
          <Button leftIcon={<Plus />} onClick={openCreate}>
            Add endpoint
          </Button>
        )
      }
    >
      <Tabs defaultValue="endpoints">
        <TabsList>
          <TabsTrigger value="endpoints">Endpoints</TabsTrigger>
          <TabsTrigger value="deliveries">Delivery log</TabsTrigger>
        </TabsList>
        <TabsContent value="endpoints">
          <DataTable
            label="Webhook endpoints"
            columns={columns}
            rows={data?.items}
            total={data?.total}
            pageCount={data?.pageCount}
            getRowId={(w) => w.id}
            state={list.state}
            onStateChange={list.set}
            onSort={list.toggleSort}
            loading={isLoading}
            fetching={isFetching}
            error={error}
            onRetry={() => refetch()}
            searchPlaceholder="Search endpoints"
            filters={[STATUS_FILTER]}
            onRowClick={(w) => setDetailId(w.id)}
            rowActions={[
              { label: "View deliveries", icon: <Eye />, onSelect: (w) => setDetailId(w.id) },
              { label: "Send test event", icon: <Send />, onSelect: (w) => tester.send(w.id), hidden: () => !canUpdate },
              { label: "Edit", icon: <Pencil />, onSelect: openEdit, hidden: () => !canUpdate },
              { label: "Pause", icon: <Pause />, onSelect: (w) => setStatus(w, "PAUSED"), hidden: (w) => !canUpdate || w.status !== "ACTIVE" },
              { label: "Activate", icon: <Play />, onSelect: (w) => setStatus(w, "ACTIVE"), hidden: (w) => !canUpdate || w.status === "ACTIVE" },
              { label: "Rotate secret", icon: <KeyRound />, onSelect: rotate, hidden: () => !canUpdate },
              { label: "Delete", icon: <Trash2 />, destructive: true, separator: true, onSelect: remove, hidden: () => !canDelete },
            ]}
            emptyState={
              <div className="grid justify-items-center gap-3 py-10 text-center">
                <WebhookIcon className="size-8 text-muted-foreground" aria-hidden />
                <p className="font-semibold">No webhook endpoints yet</p>
                <p className="max-w-sm text-sm text-muted-foreground">Add an endpoint to receive events like new users, role changes or billing updates as they happen.</p>
                {canCreate && (
                  <Button size="sm" leftIcon={<Plus />} onClick={openCreate}>
                    Add your first endpoint
                  </Button>
                )}
              </div>
            }
          />
        </TabsContent>
        <TabsContent value="deliveries">
          <DeliveryLog showEndpoint />
        </TabsContent>
      </Tabs>
      <MountOnOpen open={formOpen}>
        <WebhookFormDrawer open={formOpen} onOpenChange={setFormOpen} webhook={editing} onCreated={(s, w) => revealSecret("Your webhook signing secret", s, w.url)} />
      </MountOnOpen>
      <MountOnOpen open={!!detailId}>
        <WebhookDetailSheet
          id={detailId}
          onClose={() => setDetailId(null)}
          onEdit={(w) => {
            setDetailId(null);
            openEdit(w);
          }}
          onRotate={rotate}
        />
      </MountOnOpen>
      <SecretRevealDialog secret={secret} onClose={() => setSecret(null)} />
      {tester.dialog}
    </PageShell>
  );
}
