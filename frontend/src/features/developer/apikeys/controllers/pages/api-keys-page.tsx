import * as React from "react";
import { Button } from "@wavenexa/ui";
import { MountOnOpen } from "@/shared/views/components/lazy";
import { Ban, Eye, KeyRound, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { DataTable, PageShell, StatusBadge, TimeAgo, formatDate, formatNumber, useActionParam, useCan, useConfirm, useIdParam, useListState, type DataTableColumn, lazyOverlay } from "@/shared";
import { useApiKeyMutations, useApiKeys, useGrantableScopes } from "@/features/developer/apikeys/services/api";
import type { ApiKey } from "@/features/developer/apikeys/models/types";
import { ScopeBadges } from "@/features/developer/apikeys/views/components/scope-picker";
import type { RevealedSecret } from "@/features/developer/apikeys/views/components/secret-reveal-dialog";

const ApiKeyFormDialog = lazyOverlay(() => import("@/features/developer/apikeys/views/components/api-key-form").then((m) => m.ApiKeyFormDialog), (p) => p.open);
const ApiKeyDetailSheet = lazyOverlay(() => import("@/features/developer/apikeys/views/components/api-key-detail").then((m) => m.ApiKeyDetailSheet), (p) => !!p.id);
const SecretRevealDialog = lazyOverlay(() => import("@/features/developer/apikeys/views/components/secret-reveal-dialog").then((m) => m.SecretRevealDialog), (p) => !!p.secret);

const STATUS_FILTER = {
  id: "status",
  label: "Status",
  options: [
    { value: "active", label: "Active" },
    { value: "expired", label: "Expired" },
    { value: "revoked", label: "Deactivated" },
  ],
};

/**
 * Organization API keys: searchable/filterable table, create with a scope picker, one-time key
 * reveal, regenerate / deactivate / delete confirmations and a detail drawer with usage.
 */
export function ApiKeysPage() {
  const list = useListState({ sort: "createdAt", order: "desc" });
  const { data, isLoading, isFetching, error, refetch } = useApiKeys(list.query);
  const m = useApiKeyMutations();
  const confirm = useConfirm();
  const canCreate = useCan("apikey:create");
  const canUpdate = useCan("apikey:update");
  const canDelete = useCan("apikey:delete");
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ApiKey | null>(null);
  const [secret, setSecret] = React.useState<RevealedSecret | null>(null);
  const [detailId, setDetailId] = useIdParam();
  const scopes = useGrantableScopes("/api-keys/scopes", formOpen);

  const openCreate = React.useCallback(() => {
    setEditing(null);
    setFormOpen(true);
  }, []);
  const openEdit = (k: ApiKey) => {
    setEditing(k);
    setFormOpen(true);
  };
  useActionParam("create", openCreate);

  const reveal = (title: string, key: string, name: string) =>
    setSecret({
      title,
      label: "API key",
      value: key,
      description: (
        <>
          Use it as the <code className="font-mono">x-api-key</code> header for <strong>{name}</strong>.
        </>
      ),
    });

  const regenerate = (k: ApiKey) =>
    confirm({
      title: `Regenerate ${k.name}?`,
      description: "A new key is issued with the same scopes and expiry. The current key stops working immediately, so update every integration that uses it.",
      confirmLabel: "Regenerate key",
      destructive: true,
      onConfirm: async () => {
        const r = await m.regenerate.mutateAsync(k);
        reveal("Your regenerated API key", r.key, r.apiKey.name);
      },
    });
  const revoke = (k: ApiKey) =>
    confirm({
      title: `Deactivate ${k.name}?`,
      description: "Requests made with this key will be rejected from now on. The key and its history are kept; this can't be undone.",
      confirmLabel: "Deactivate key",
      destructive: true,
      onConfirm: () => m.revoke.mutateAsync(k),
    });
  const remove = (k: ApiKey) =>
    confirm({
      title: `Delete ${k.name}?`,
      description: "The key stops working immediately and its usage statistics are deleted.",
      confirmLabel: "Delete key",
      destructive: true,
      typeToConfirm: k.status === "ACTIVE" ? k.name : undefined,
      onConfirm: async () => {
        await m.remove.mutateAsync(k);
        if (detailId === k.id) setDetailId(null);
      },
    });

  const columns: DataTableColumn<ApiKey>[] = [
    {
      id: "name",
      header: "Name",
      sortField: "name",
      cell: (k) => (
        <div className="min-w-0">
          <p className="truncate font-semibold">{k.name}</p>
          <p className="truncate font-mono text-xs text-muted-foreground">{k.prefix}…</p>
        </div>
      ),
    },
    { id: "status", header: "Status", cell: (k) => <StatusBadge status={k.status} label={k.status === "REVOKED" ? "Deactivated" : undefined} /> },
    { id: "scopes", header: "Scopes", cell: (k) => <ScopeBadges scopes={k.scopes} max={3} />, hideOnMobile: true },
    { id: "lastUsedAt", header: "Last used", sortField: "lastUsedAt", cell: (k) => <TimeAgo value={k.lastUsedAt} />, hideOnMobile: true },
    { id: "usageCount", header: "Requests", sortField: "usageCount", cell: (k) => formatNumber(k.usageCount), className: "tabular-nums", hideOnMobile: true },
    { id: "expiresAt", header: "Expires", sortField: "expiresAt", cell: (k) => (k.expiresAt ? formatDate(k.expiresAt) : <span className="text-muted-foreground">Never</span>), hideOnMobile: true },
  ];

  return (
    <PageShell
      title="API Keys"
      description="Keys for server-to-server access to this organization's API. Each key is limited to the scopes you give it."
      icon={<KeyRound />}
      permission="apikey:read"
      actions={
        canCreate && (
          <Button leftIcon={<Plus />} onClick={openCreate}>
            New API key
          </Button>
        )
      }
    >
      <DataTable
        label="API keys"
        columns={columns}
        rows={data?.items}
        total={data?.total}
        pageCount={data?.pageCount}
        getRowId={(k) => k.id}
        state={list.state}
        onStateChange={list.set}
        onSort={list.toggleSort}
        loading={isLoading}
        fetching={isFetching}
        error={error}
        onRetry={() => refetch()}
        searchPlaceholder="Search keys"
        filters={[STATUS_FILTER]}
        onRowClick={(k) => setDetailId(k.id)}
        rowActions={[
          { label: "View usage", icon: <Eye />, onSelect: (k) => setDetailId(k.id) },
          { label: "Edit", icon: <Pencil />, onSelect: openEdit, hidden: (k) => !canUpdate || k.status === "REVOKED" },
          { label: "Regenerate", icon: <RefreshCw />, onSelect: regenerate, hidden: (k) => !canCreate || k.status === "REVOKED" },
          { label: "Deactivate", icon: <Ban />, onSelect: revoke, hidden: (k) => !canDelete || k.status === "REVOKED", separator: true },
          { label: "Delete", icon: <Trash2 />, destructive: true, onSelect: remove, hidden: () => !canDelete },
        ]}
        emptyState={
          <div className="grid justify-items-center gap-3 py-10 text-center">
            <KeyRound className="size-8 text-muted-foreground" aria-hidden />
            <p className="font-semibold">No API keys yet</p>
            <p className="max-w-sm text-sm text-muted-foreground">Create a key to call the API from your servers, CI or automation tools.</p>
            {canCreate && (
              <Button size="sm" leftIcon={<Plus />} onClick={openCreate}>
                Create your first key
              </Button>
            )}
          </div>
        }
      />
      <MountOnOpen open={formOpen}>
        <ApiKeyFormDialog
          open={formOpen}
          onOpenChange={setFormOpen}
          apiKey={editing}
          groups={scopes.data}
          groupsLoading={scopes.isLoading}
          onSave={async (body, current) => {
            if (current) {
              await m.update.mutateAsync({ id: current.id, body });
            } else {
              const r = await m.create.mutateAsync({ name: body.name!, scopes: body.scopes ?? [], description: body.description, expiresAt: body.expiresAt });
              reveal("Your new API key", r.key, r.apiKey.name);
            }
          }}
        />
      </MountOnOpen>
      <MountOnOpen open={!!detailId}>
        <ApiKeyDetailSheet
          id={detailId}
          onClose={() => setDetailId(null)}
          onEdit={openEdit}
          onRegenerate={regenerate}
          onRevoke={revoke}
        />
      </MountOnOpen>
      <SecretRevealDialog secret={secret} onClose={() => setSecret(null)} />
    </PageShell>
  );
}
