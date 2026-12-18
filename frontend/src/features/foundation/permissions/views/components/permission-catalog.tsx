import * as React from "react";
import { Badge, Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, SearchInput, Skeleton } from "@wavenexa/ui";
import { BookKey, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { ErrorState, FormDialog, SectionCard, useCan, useConfirm, type FieldConfig } from "@/shared";
import { useCustomPermissions, usePermissionCatalog, usePermissionMutations } from "@/features/foundation/permissions/services/api";
import { customPermissionSchema, type CustomPermissionInput } from "@/features/foundation/permissions/models/schemas";
import type { CatalogEntry } from "@/features/foundation/permissions/models/types";

function fields(editing: boolean, modules: string[]): FieldConfig<CustomPermissionInput>[] {
  return [
    {
      name: "key",
      label: "Key",
      type: "text",
      required: true,
      placeholder: "reports:approve",
      disabled: editing,
      description: editing ? "Keys can't change once created: code and API keys depend on them." : 'Format "<resource>:<action>". Used by code and API key scopes.',
    },
    { name: "name", label: "Name", type: "text", required: true, placeholder: "Approve reports" },
    {
      name: "module",
      label: "Group",
      type: "text",
      required: true,
      placeholder: modules[0] ?? "Reports",
      description: "Where it appears in the matrix. Use an existing group name to add it there.",
    },
    { name: "description", label: "Description", type: "textarea", rows: 2, placeholder: "What holders of this permission can do" },
  ];
}

/** The permission catalog: system permissions (read-only) and custom ones (create / edit / delete). */
export function PermissionCatalogPanel() {
  const { data, isLoading, error, refetch } = usePermissionCatalog();
  const custom = useCustomPermissions();
  const { create, update, remove } = usePermissionMutations();
  const confirm = useConfirm();
  const canCreate = useCan("role:create");
  const canUpdate = useCan("role:update");
  const canDelete = useCan("role:delete");
  const [search, setSearch] = React.useState("");
  const [dialog, setDialog] = React.useState<{ open: boolean; entry: CatalogEntry | null }>({ open: false, entry: null });

  const roleCounts = React.useMemo(() => new Map((custom.data?.items ?? []).map((p) => [p.id, p.roleCount])), [custom.data]);
  const q = search.trim().toLowerCase();
  const groups = (data?.groups ?? [])
    .map((g) => ({ ...g, permissions: q ? g.permissions.filter((p) => [p.key, p.name, g.module, p.description ?? ""].some((s) => s.toLowerCase().includes(q))) : g.permissions }))
    .filter((g) => g.permissions.length > 0);
  const modules = (data?.groups ?? []).map((g) => g.module);
  const editing = dialog.entry;

  if (isLoading) {
    return (
      <div className="grid gap-3" aria-busy="true">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-48" />
        <Skeleton className="h-48" />
      </div>
    );
  }
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />;

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchInput size="sm" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search permissions" aria-label="Search permissions" wrapperClassName="sm:max-w-xs" />
        <div className="flex items-center gap-2 text-xs text-muted-foreground sm:ml-auto">
          <Badge variant="secondary" size="sm">
            {data.systemCount} system
          </Badge>
          <Badge variant="info" size="sm">
            {data.customCount} custom
          </Badge>
          {canCreate && (
            <Button size="sm" leftIcon={<Plus />} onClick={() => setDialog({ open: true, entry: null })}>
              New permission
            </Button>
          )}
        </div>
      </div>

      {groups.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">No permissions match “{search}”.</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {groups.map((g) => (
            <SectionCard key={g.module} title={g.module} description={`${g.permissions.length} permission${g.permissions.length === 1 ? "" : "s"}`}>
              <ul className="-mx-2 grid gap-0.5">
                {g.permissions.map((p) => (
                  <li key={p.key} className="flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-muted/40">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold">{p.name}</span>
                        <code className="rounded bg-muted px-1.5 py-px font-mono text-2xs">{p.key}</code>
                        {p.system ? (
                          <Badge variant="secondary" size="sm">
                            System
                          </Badge>
                        ) : (
                          <Badge variant="info" size="sm">
                            Custom{p.id && roleCounts.has(p.id) ? ` · ${roleCounts.get(p.id)} role${roleCounts.get(p.id) === 1 ? "" : "s"}` : ""}
                          </Badge>
                        )}
                      </div>
                      {p.description && <p className="mt-0.5 text-xs text-muted-foreground">{p.description}</p>}
                    </div>
                    {!p.system && (canUpdate || canDelete) && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${p.key}`}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                          {canUpdate && (
                            <DropdownMenuItem onSelect={() => setDialog({ open: true, entry: p })}>
                              <Pencil /> Edit
                            </DropdownMenuItem>
                          )}
                          {canDelete && (
                            <>
                              {canUpdate && <DropdownMenuSeparator />}
                              <DropdownMenuItem
                                variant="destructive"
                                onSelect={() =>
                                  confirm({
                                    title: `Delete ${p.key}?`,
                                    description: "It is removed from every role and per-user override. Code checking this key will deny access.",
                                    confirmLabel: "Delete permission",
                                    destructive: true,
                                    typeToConfirm: p.key,
                                    onConfirm: () => remove.mutateAsync({ id: p.id!, key: p.key }),
                                  })
                                }
                              >
                                <Trash2 /> Delete
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </li>
                ))}
              </ul>
            </SectionCard>
          ))}
        </div>
      )}

      {data.customCount === 0 && !q && (
        <div className="flex items-start gap-3 rounded-2xl border border-dashed border-border p-5">
          <BookKey className="mt-0.5 size-5 text-primary" aria-hidden />
          <div className="grid gap-1 text-sm">
            <p className="font-semibold">Custom permissions</p>
            <p className="text-muted-foreground">
              Define your own keys (e.g. <code className="font-mono text-xs">reports:approve</code>) to control access in your integrations and future modules. Grant them through custom roles or per-user overrides.
            </p>
          </div>
        </div>
      )}

      <FormDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        title={editing ? `Edit ${editing.key}` : "New custom permission"}
        description={editing ? "Rename it or move it to another group." : "Add a permission you can grant through custom roles and overrides."}
        schema={customPermissionSchema}
        resetKey={editing?.id ?? `new-${dialog.open}`}
        defaultValues={{ key: editing?.key ?? "", name: editing?.name ?? "", module: editing?.module ?? "", description: editing?.description ?? "" }}
        fields={fields(!!editing, modules)}
        submitLabel={editing ? "Save" : "Create permission"}
        onSubmit={async (values) => {
          if (editing) {
            const { key: _k, ...body } = values;
            await update.mutateAsync({ id: editing.id!, body });
          } else {
            await create.mutateAsync(values);
          }
          setDialog({ open: false, entry: null });
        }}
      />
    </div>
  );
}
