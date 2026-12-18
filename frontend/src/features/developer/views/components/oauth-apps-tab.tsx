import * as React from "react";
import { Button } from "@wavenexa/ui";
import { AppWindow, KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { CodeValue, DataTable, FormDialog, KeyValue, TimeAgo, useConfirm, type DataTableColumn, type FieldConfig } from "@/shared";
import { useGrantableScopes } from "@/features/developer/apikeys/services/api";
import { ScopeBadges, ScopePicker } from "@/features/developer/apikeys/views/components/scope-picker";
import type { RevealedSecret } from "@/features/developer/apikeys/views/components/secret-reveal-dialog";
import { useDeveloperMutations, useOAuthApps } from "@/features/developer/services/api";
import { oauthAppSchema, redirectUriError, type OAuthAppInput } from "@/features/developer/models/schemas";
import type { OAuthApp } from "@/features/developer/models/types";

function OAuthAppDialog({ open, onOpenChange, app, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; app: OAuthApp | null; onCreated: (s: RevealedSecret) => void }) {
  const { createApp, updateApp } = useDeveloperMutations();
  const scopes = useGrantableScopes("/developer/tokens/scopes", open);
  const editing = !!app;

  const fields: FieldConfig<OAuthAppInput>[] = [
    { name: "name", label: "App name", type: "text", required: true, placeholder: "Acme Helpdesk" },
    { name: "description", label: "Description", type: "textarea", rows: 2, placeholder: "Shown to people who authorize the app" },
    { name: "homepageUrl", label: "Homepage URL", type: "url", placeholder: "https://helpdesk.acme.com" },
    {
      name: "redirectUris",
      label: "Redirect URIs",
      type: "tags",
      required: true,
      placeholder: "https://helpdesk.acme.com/oauth/callback",
      description: "Exact callback URLs, press Enter after each. https only, except http://localhost for development.",
      validateTag: redirectUriError,
    },
    {
      name: "scopes",
      label: "Scopes the app may request",
      type: "custom",
      description: "Limited to permissions you hold.",
      render: ({ value, onChange, id, invalid }) => (
        <ScopePicker id={id} invalid={invalid} groups={scopes.data} loading={scopes.isLoading} value={(value as string[]) ?? []} onChange={onChange} />
      ),
    },
  ];

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={editing ? `Edit ${app.name}` : "Register an OAuth app"}
      description={editing ? `Client ID ${app.clientId}` : "Lets a third-party application act in this organization with the scopes you allow."}
      schema={oauthAppSchema}
      resetKey={`${app?.id ?? "new"}-${open}`}
      defaultValues={{
        name: app?.name ?? "",
        description: app?.description ?? "",
        homepageUrl: app?.homepageUrl ?? "",
        redirectUris: app?.redirectUris ?? [],
        scopes: app?.scopes ?? [],
      }}
      fields={fields}
      submitLabel={editing ? "Save changes" : "Register app"}
      onSubmit={async (v) => {
        const body = { ...v, description: v.description ?? null, homepageUrl: v.homepageUrl ?? null };
        if (editing) {
          await updateApp.mutateAsync({ id: app.id, body });
        } else {
          const r = await createApp.mutateAsync(body);
          onCreated({
            title: `${r.app.name} is registered`,
            label: "Client secret",
            value: r.clientSecret,
            details: <KeyValue items={[{ label: "Client ID", value: <CodeValue value={r.app.clientId} /> }]} />,
          });
        }
        onOpenChange(false);
      }}
    />
  );
}

/** OAuth app registrations: list, register, edit, rotate client secret, delete. */
export function OAuthAppsTab({ onSecret }: { onSecret: (s: RevealedSecret) => void }) {
  const { data, isLoading, error, refetch } = useOAuthApps();
  const { rotateAppSecret, deleteApp } = useDeveloperMutations();
  const confirm = useConfirm();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<OAuthApp | null>(null);

  const openCreate = () => {
    setEditing(null);
    setOpen(true);
  };

  const columns: DataTableColumn<OAuthApp>[] = [
    {
      id: "name",
      header: "App",
      cell: (a) => (
        <div className="min-w-0">
          <p className="truncate font-semibold">{a.name}</p>
          <p className="truncate font-mono text-xs text-muted-foreground">{a.clientId}</p>
        </div>
      ),
    },
    { id: "redirects", header: "Redirect URIs", cell: (a) => <span className="tabular-nums">{a.redirectUris.length}</span>, hideOnMobile: true },
    { id: "scopes", header: "Scopes", cell: (a) => <ScopeBadges scopes={a.scopes} max={3} />, hideOnMobile: true },
    { id: "updatedAt", header: "Updated", cell: (a) => <TimeAgo value={a.updatedAt} />, hideOnMobile: true },
  ];

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-2xl text-sm text-muted-foreground">
          Register applications that integrate with this organization. Each gets a client ID and a client secret that is shown once.
        </p>
        <Button leftIcon={<Plus />} onClick={openCreate}>
          Register app
        </Button>
      </div>
      <DataTable
        label="OAuth apps"
        columns={columns}
        rows={data}
        getRowId={(a) => a.id}
        loading={isLoading}
        error={error}
        onRetry={() => refetch()}
        onRowClick={(a) => {
          setEditing(a);
          setOpen(true);
        }}
        rowActions={[
          {
            label: "Edit",
            icon: <Pencil />,
            onSelect: (a) => {
              setEditing(a);
              setOpen(true);
            },
          },
          {
            label: "Rotate client secret",
            icon: <KeyRound />,
            onSelect: (a) =>
              confirm({
                title: `Rotate the client secret of ${a.name}?`,
                description: "The current secret stops working immediately. Update the app's configuration with the new one.",
                confirmLabel: "Rotate secret",
                destructive: true,
                onConfirm: async () => {
                  const r = await rotateAppSecret.mutateAsync(a);
                  onSecret({
                    title: "New client secret",
                    label: "Client secret",
                    value: r.clientSecret,
                    details: <KeyValue items={[{ label: "Client ID", value: <CodeValue value={r.app.clientId} /> }]} />,
                  });
                },
              }),
          },
          {
            label: "Delete",
            icon: <Trash2 />,
            destructive: true,
            separator: true,
            onSelect: (a) =>
              confirm({
                title: `Delete ${a.name}?`,
                description: "The app can no longer authenticate against this organization.",
                confirmLabel: "Delete app",
                destructive: true,
                typeToConfirm: a.name,
                onConfirm: () => deleteApp.mutateAsync(a),
              }),
          },
        ]}
        emptyState={
          <div className="grid justify-items-center gap-3 py-10 text-center">
            <AppWindow className="size-8 text-muted-foreground" aria-hidden />
            <p className="font-semibold">No OAuth apps registered</p>
            <Button size="sm" leftIcon={<Plus />} onClick={openCreate}>
              Register your first app
            </Button>
          </div>
        }
      />
      <OAuthAppDialog open={open} onOpenChange={setOpen} app={editing} onCreated={onSecret} />
    </div>
  );
}
