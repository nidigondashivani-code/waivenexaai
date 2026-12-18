import * as React from "react";
import {
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  SearchInput,
  Skeleton,
} from "@wavenexa/ui";
import { Copy, Crown, Eye, KeyRound, Lock, Pencil, Plus, ShieldCheck, Trash2, Users } from "lucide-react";
import { MountOnOpen } from "@/shared/views/components/lazy";
import { DataTable, ErrorState, PageShell, SectionCard, TimeAgo, useActionParam, useCan, useConfirm, useIdParam, type DataTableColumn, lazyOverlay } from "@/shared";
import { useRoleMutations, useRoles } from "@/features/foundation/roles/services/api";
import type { CustomRole, RoleRef, SystemRoleInfo } from "@/features/foundation/roles/models/types";
import { PermissionChecklist } from "@/features/foundation/roles/views/components/permission-checklist";

const RoleEditorDrawer = lazyOverlay(() => import("@/features/foundation/roles/views/components/role-editor").then((m) => m.RoleEditorDrawer), (p) => p.open);
const RoleMembersSheet = lazyOverlay(() => import("@/features/foundation/roles/views/components/role-members").then((m) => m.RoleMembersSheet), (p) => !!p.target);

const SYSTEM_ICONS: Record<string, React.ReactNode> = {
  OWNER: <Crown />,
  ADMIN: <ShieldCheck />,
  MANAGER: <Users />,
  MEMBER: <KeyRound />,
  VIEWER: <Eye />,
};

/**
 * Roles: the five read-only system roles as cards and the organization's custom roles as a table,
 * with the role editor (grouped permission checkboxes), duplicate, delete and the members view.
 * Deep links: `?action=create` opens the editor, `?id=<roleId>` opens a custom role's members.
 */
export function RolesPage() {
  const { data, isLoading, error, refetch } = useRoles();
  const { duplicate, remove } = useRoleMutations();
  const confirm = useConfirm();
  const canCreate = useCan("role:create");
  const canUpdate = useCan("role:update");
  const canDelete = useCan("role:delete");
  const canSeeMembers = useCan("member:read");
  const [search, setSearch] = React.useState("");
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<CustomRole | null>(null);
  const [template, setTemplate] = React.useState<{ name: string; permissions: string[] } | null>(null);
  const [viewing, setViewing] = React.useState<SystemRoleInfo | null>(null);
  const [systemMembers, setSystemMembers] = React.useState<SystemRoleInfo | null>(null);
  const [idParam, setIdParam] = useIdParam();

  const openCreate = React.useCallback(() => {
    setEditing(null);
    setTemplate(null);
    setEditorOpen(true);
  }, []);
  useActionParam("create", openCreate);
  const openEdit = (r: CustomRole) => {
    setEditing(r);
    setTemplate(null);
    setEditorOpen(true);
  };
  const fromTemplate = (r: SystemRoleInfo) => {
    setEditing(null);
    setTemplate({ name: `${r.name} (custom)`, permissions: r.permissions });
    setEditorOpen(true);
  };

  const custom = data?.custom ?? [];
  const q = search.trim().toLowerCase();
  const filtered = q ? custom.filter((r) => [r.name, r.key, r.description ?? ""].some((s) => s.toLowerCase().includes(q))) : custom;
  const customTarget = idParam ? custom.find((r) => r.id === idParam) : undefined;
  const membersTarget: RoleRef | null = systemMembers ? { kind: "system", role: systemMembers } : customTarget ? { kind: "custom", role: customTarget } : null;

  const columns: DataTableColumn<CustomRole>[] = [
    {
      id: "name",
      header: "Role",
      cell: (r) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="size-3 shrink-0 rounded-full ring-2 ring-surface" style={{ backgroundColor: r.color }} aria-hidden />
          <div className="min-w-0">
            <p className="truncate font-semibold">{r.name}</p>
            <p className="truncate font-mono text-2xs text-muted-foreground">{r.key}</p>
          </div>
        </div>
      ),
    },
    { id: "description", header: "Description", cell: (r) => <span className="line-clamp-2 text-sm text-muted-foreground">{r.description || "—"}</span>, hideOnMobile: true },
    { id: "permissions", header: "Permissions", cell: (r) => <Badge variant="soft" size="sm">{r.permissions.length}</Badge> },
    { id: "members", header: "Members", cell: (r) => r.memberCount, className: "tabular-nums" },
    { id: "updatedAt", header: "Updated", cell: (r) => <TimeAgo value={r.updatedAt} />, hideOnMobile: true },
  ];

  return (
    <PageShell
      title="Roles"
      description="System roles define everyone's base access. Custom roles add permissions on top for specific people."
      icon={<ShieldCheck />}
      permission="role:read"
      actions={
        canCreate && (
          <Button leftIcon={<Plus />} onClick={openCreate}>
            New role
          </Button>
        )
      }
    >
      {error && !data ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : (
        <>
          <section aria-labelledby="system-roles" className="grid gap-3">
            <div className="flex items-center gap-2">
              <h2 id="system-roles" className="text-base font-bold">
                System roles
              </h2>
              <Badge variant="secondary" size="sm">
                <Lock aria-hidden /> Read-only
              </Badge>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
              {isLoading
                ? Array.from({ length: 5 }, (_, i) => (
                    <Card key={i} padding="sm" className="gap-3">
                      <Skeleton className="h-9 w-9 rounded-xl" />
                      <Skeleton className="h-4 w-28" />
                      <Skeleton className="h-10 w-full" />
                    </Card>
                  ))
                : data?.system.map((r) => (
                    <Card key={r.key} padding="sm" className="gap-3 transition-shadow hover:shadow-md">
                      <div className="flex items-start justify-between gap-2">
                        <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary-soft-foreground [&_svg]:size-4.5">{SYSTEM_ICONS[r.key]}</span>
                        <Badge variant="outline" size="sm" className="font-mono">
                          {r.key}
                        </Badge>
                      </div>
                      <div className="grid gap-1">
                        <h3 className="font-bold">{r.name}</h3>
                        <p className="text-xs text-muted-foreground">{r.description}</p>
                      </div>
                      <div className="mt-auto flex items-center gap-3 text-xs text-muted-foreground">
                        <span>
                          <strong className="text-foreground tabular-nums">{r.permissions.length}</strong> permissions
                        </span>
                        <span>
                          <strong className="text-foreground tabular-nums">{r.memberCount}</strong> {r.memberCount === 1 ? "member" : "members"}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Button size="xs" variant="outline" onClick={() => setViewing(r)}>
                          Permissions
                        </Button>
                        {canSeeMembers && (
                          <Button size="xs" variant="ghost" onClick={() => setSystemMembers(r)}>
                            Members
                          </Button>
                        )}
                        {canCreate && r.key !== "OWNER" && (
                          <Button size="xs" variant="ghost" leftIcon={<Copy />} onClick={() => fromTemplate(r)} aria-label={`Create a custom role from ${r.name}`}>
                            Copy
                          </Button>
                        )}
                      </div>
                    </Card>
                  ))}
            </div>
          </section>

          <SectionCard
            title="Custom roles"
            description="Assigned on top of a member's base role. Changes apply immediately to everyone who has the role."
            action={<SearchInput size="sm" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search roles" aria-label="Search custom roles" wrapperClassName="w-56" />}
          >
            <DataTable
              label="Custom roles"
              columns={columns}
              rows={data ? filtered : undefined}
              getRowId={(r) => r.id}
              loading={isLoading}
              error={error}
              onRetry={() => refetch()}
              onRowClick={canSeeMembers ? (r) => setIdParam(r.id) : undefined}
              rowActions={[
                { label: "Members", icon: <Users />, onSelect: (r) => setIdParam(r.id), hidden: () => !canSeeMembers },
                { label: "Edit", icon: <Pencil />, onSelect: openEdit, hidden: () => !canUpdate },
                { label: "Duplicate", icon: <Copy />, onSelect: (r) => duplicate.mutate(r), hidden: () => !canCreate },
                {
                  label: "Delete",
                  icon: <Trash2 />,
                  destructive: true,
                  separator: true,
                  hidden: () => !canDelete,
                  onSelect: (r) =>
                    confirm({
                      title: `Delete ${r.name}?`,
                      description:
                        r.memberCount > 0
                          ? `${r.memberCount} ${r.memberCount === 1 ? "person loses" : "people lose"} the permissions this role grants. Their base role is unchanged.`
                          : "Nobody has this role. This can't be undone.",
                      confirmLabel: "Delete role",
                      destructive: true,
                      typeToConfirm: r.memberCount > 0 ? r.name : undefined,
                      onConfirm: () => remove.mutateAsync(r),
                    }),
                },
              ]}
              emptyState={
                <div className="grid justify-items-center gap-3 py-8 text-center">
                  <KeyRound className="size-8 text-muted-foreground" aria-hidden />
                  <p className="font-semibold">{q ? "No roles match your search" : "No custom roles yet"}</p>
                  <p className="max-w-sm text-sm text-muted-foreground">
                    Create roles like “Support Lead” or “Finance Reviewer” to give specific people extra permissions.
                  </p>
                  {canCreate && !q && (
                    <Button size="sm" leftIcon={<Plus />} onClick={openCreate}>
                      Create a custom role
                    </Button>
                  )}
                </div>
              }
            />
          </SectionCard>
        </>
      )}

      <MountOnOpen open={editorOpen}>
        <RoleEditorDrawer open={editorOpen} onOpenChange={setEditorOpen} role={editing} template={template} />
      </MountOnOpen>
      <MountOnOpen open={!!membersTarget}>
        <RoleMembersSheet
          target={membersTarget}
          onClose={() => {
            setSystemMembers(null);
            if (idParam) setIdParam(null);
          }}
        />
      </MountOnOpen>
      <Dialog open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>{viewing?.name} permissions</DialogTitle>
            <DialogDescription>System roles are defined by the platform and can't be changed. Copy one into a custom role to adjust it.</DialogDescription>
          </DialogHeader>
          {viewing && <PermissionChecklist value={viewing.permissions} onChange={() => undefined} disabled />}
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}
