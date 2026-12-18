import * as React from "react";
import { dynamic } from "@/shared/controllers/router";
import { Alert, Button } from "@wavenexa/ui";
import { Ban, Plus, Trash2, UserRound } from "lucide-react";
import { MountOnOpen } from "@/shared/views/components/lazy";
import { DataTable, StatusBadge, TimeAgo, formatDate, formatNumber, useConfirm, useListState, type DataTableColumn } from "@/shared";
import { useGrantableScopes } from "@/features/developer/apikeys/services/api";
import { ScopeBadges } from "@/features/developer/apikeys/views/components/scope-picker";
import type { RevealedSecret } from "@/features/developer/apikeys/views/components/secret-reveal-dialog";
import type { ApiKey } from "@/features/developer/apikeys/models/types";
import { useDeveloperMutations, usePersonalTokens } from "@/features/developer/services/api";

// On-demand overlay: downloads the first time the create dialog opens.
const ApiKeyFormDialog = dynamic(() => import("@/features/developer/apikeys/views/components/api-key-form").then((m) => m.ApiKeyFormDialog), { loading: () => null });

const STATUS_FILTER = {
  id: "status",
  label: "Status",
  options: [
    { value: "active", label: "Active" },
    { value: "expired", label: "Expired" },
    { value: "revoked", label: "Revoked" },
  ],
};

/** The current user's personal access tokens: act as them, capped by the token's scopes. */
export function TokensTab({ onSecret }: { onSecret: (s: RevealedSecret) => void }) {
  const list = useListState({ sort: "createdAt", order: "desc", pageSize: 10 });
  const { data, isLoading, isFetching, error, refetch } = usePersonalTokens(list.query);
  const m = useDeveloperMutations();
  const confirm = useConfirm();
  const [open, setOpen] = React.useState(false);
  const scopes = useGrantableScopes("/developer/tokens/scopes", open);

  const columns: DataTableColumn<ApiKey>[] = [
    {
      id: "name",
      header: "Token",
      sortField: "name",
      cell: (t) => (
        <div className="min-w-0">
          <p className="truncate font-semibold">{t.name}</p>
          <p className="truncate font-mono text-xs text-muted-foreground">{t.prefix}…</p>
        </div>
      ),
    },
    { id: "status", header: "Status", cell: (t) => <StatusBadge status={t.status} /> },
    { id: "scopes", header: "Scopes", cell: (t) => <ScopeBadges scopes={t.scopes} max={3} />, hideOnMobile: true },
    { id: "lastUsedAt", header: "Last used", sortField: "lastUsedAt", cell: (t) => <TimeAgo value={t.lastUsedAt} />, hideOnMobile: true },
    { id: "usageCount", header: "Requests", cell: (t) => formatNumber(t.usageCount), className: "tabular-nums", hideOnMobile: true },
    { id: "expiresAt", header: "Expires", sortField: "expiresAt", cell: (t) => (t.expiresAt ? formatDate(t.expiresAt) : <span className="text-muted-foreground">Never</span>), hideOnMobile: true },
  ];

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-2xl text-sm text-muted-foreground">
          Personal access tokens act as you, limited to the scopes you choose. If your own permissions shrink, so do your tokens.
        </p>
        <Button leftIcon={<Plus />} onClick={() => setOpen(true)}>
          New token
        </Button>
      </div>
      <Alert variant="neutral">Only you can see your tokens. For shared services and automation, use an organization API key instead.</Alert>
      <DataTable
        label="Personal access tokens"
        columns={columns}
        rows={data?.items}
        total={data?.total}
        pageCount={data?.pageCount}
        getRowId={(t) => t.id}
        state={list.state}
        onStateChange={list.set}
        onSort={list.toggleSort}
        loading={isLoading}
        fetching={isFetching}
        error={error}
        onRetry={() => refetch()}
        searchPlaceholder="Search tokens"
        filters={[STATUS_FILTER]}
        rowActions={[
          {
            label: "Revoke",
            icon: <Ban />,
            hidden: (t) => t.status === "REVOKED",
            onSelect: (t) =>
              confirm({
                title: `Revoke ${t.name}?`,
                description: "Requests made with this token are rejected from now on.",
                confirmLabel: "Revoke token",
                destructive: true,
                onConfirm: () => m.revokeToken.mutateAsync(t),
              }),
          },
          {
            label: "Delete",
            icon: <Trash2 />,
            destructive: true,
            separator: true,
            onSelect: (t) =>
              confirm({
                title: `Delete ${t.name}?`,
                description: "The token stops working and its usage history is deleted.",
                confirmLabel: "Delete token",
                destructive: true,
                onConfirm: () => m.deleteToken.mutateAsync(t),
              }),
          },
        ]}
        emptyState={
          <div className="grid justify-items-center gap-3 py-10 text-center">
            <UserRound className="size-8 text-muted-foreground" aria-hidden />
            <p className="font-semibold">You have no access tokens</p>
            <Button size="sm" leftIcon={<Plus />} onClick={() => setOpen(true)}>
              Create a token
            </Button>
          </div>
        }
      />
      <MountOnOpen open={open}>
        <ApiKeyFormDialog
          open={open}
          onOpenChange={setOpen}
          apiKey={null}
          noun="access token"
          requireScopes
          groups={scopes.data}
          groupsLoading={scopes.isLoading}
          onSave={async (body) => {
            const r = await m.createToken.mutateAsync({ name: body.name!, scopes: body.scopes ?? [], description: body.description, expiresAt: body.expiresAt });
            onSecret({
              title: "Your new access token",
              label: "Access token",
              value: r.key,
              description: (
                <>
                  Send it as <code className="font-mono">x-api-key</code> or <code className="font-mono">Authorization: Bearer</code>. It acts as you.
                </>
              ),
            });
          }}
        />
      </MountOnOpen>
    </div>
  );
}
