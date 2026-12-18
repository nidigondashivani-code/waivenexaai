import * as React from "react";
import { Badge, Button } from "@wavenexa/ui";
import { Eye, Pencil, Plus, Trash2, UsersRound } from "lucide-react";
import { MountOnOpen } from "@/shared/views/components/lazy";
import { DataTable, PageShell, TimeAgo, UserCell, useActionParam, useCan, useConfirm, useIdParam, useListState, type DataTableColumn, lazyOverlay } from "@/shared";
import { useDepartmentOptions, useTeamMutations, useTeams } from "@/features/organization/teams/services/api";
import type { Team } from "@/features/organization/teams/models/types";

const TeamFormDrawer = lazyOverlay(() => import("@/features/organization/teams/views/components/team-form").then((m) => m.TeamFormDrawer), (p) => p.open);
const TeamDetailSheet = lazyOverlay(() => import("@/features/organization/teams/views/components/team-detail").then((m) => m.TeamDetailSheet), (p) => !!p.id);

/**
 * Teams: server-side table (search, department filter, sort, pagination), create/edit drawer,
 * detail drawer with member management, `?action=create` and `?id=` deep links.
 */
export function TeamsPage() {
  const list = useListState({ sort: "name", order: "asc" });
  const { data, isLoading, isFetching, error, refetch } = useTeams(list.query);
  const departments = useDepartmentOptions();
  const { remove } = useTeamMutations();
  const confirm = useConfirm();
  const canCreate = useCan("team:create");
  const canUpdate = useCan("team:update");
  const canDelete = useCan("team:delete");
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Team | null>(null);
  const [detailId, setDetailId] = useIdParam();

  const openCreate = React.useCallback(() => {
    setEditing(null);
    setFormOpen(true);
  }, []);
  const openEdit = (t: Team) => {
    setEditing(t);
    setFormOpen(true);
  };
  useActionParam("create", openCreate);

  const columns: DataTableColumn<Team>[] = [
    {
      id: "name",
      header: "Team",
      sortField: "name",
      cell: (t) => (
        <div className="min-w-0">
          <p className="truncate font-semibold">{t.name}</p>
          {t.description && <p className="truncate text-xs text-muted-foreground">{t.description}</p>}
        </div>
      ),
    },
    {
      id: "department",
      header: "Department",
      cell: (t) =>
        t.department ? (
          <Badge variant="outline" size="sm">
            {t.department.name}
          </Badge>
        ) : (
          <span className="text-sm text-muted-foreground">—</span>
        ),
      hideOnMobile: true,
    },
    { id: "manager", header: "Manager", cell: (t) => <UserCell user={t.manager} />, hideOnMobile: true },
    { id: "members", header: "Members", cell: (t) => t.memberCount, className: "tabular-nums" },
    { id: "updatedAt", header: "Updated", sortField: "updatedAt", cell: (t) => <TimeAgo value={t.updatedAt} />, hideOnMobile: true },
  ];

  return (
    <PageShell
      title="Teams"
      description="Cross-functional teams with a manager and members, optionally inside a department."
      icon={<UsersRound />}
      permission="team:read"
      actions={
        canCreate && (
          <Button leftIcon={<Plus />} onClick={openCreate}>
            New team
          </Button>
        )
      }
    >
      <DataTable
        label="Teams"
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
        searchPlaceholder="Search teams"
        filters={
          departments.data
            ? [{ id: "departmentId", label: "Departments", options: [{ value: "none", label: "No department" }, ...departments.data] }]
            : undefined
        }
        onRowClick={(t) => setDetailId(t.id)}
        rowActions={[
          { label: "View", icon: <Eye />, onSelect: (t) => setDetailId(t.id) },
          { label: "Edit", icon: <Pencil />, onSelect: openEdit, hidden: () => !canUpdate },
          {
            label: "Delete",
            icon: <Trash2 />,
            destructive: true,
            separator: true,
            hidden: () => !canDelete,
            onSelect: (t) =>
              confirm({
                title: `Delete ${t.name}?`,
                description: "Its members stay in the organization; only the team and its member list are removed.",
                confirmLabel: "Delete team",
                destructive: true,
                onConfirm: () => remove.mutateAsync(t),
              }),
          },
        ]}
        emptyState={
          <div className="grid justify-items-center gap-3 py-10 text-center">
            <UsersRound className="size-8 text-muted-foreground" aria-hidden />
            <p className="font-semibold">No teams yet</p>
            <p className="max-w-sm text-sm text-muted-foreground">Teams group people who work together, with a manager responsible for them.</p>
            {canCreate && (
              <Button size="sm" leftIcon={<Plus />} onClick={openCreate}>
                Create your first team
              </Button>
            )}
          </div>
        }
      />
      <TeamFormDrawer open={formOpen} onOpenChange={setFormOpen} team={editing} />
      <MountOnOpen open={!!detailId}>
        <TeamDetailSheet
          id={detailId}
          onClose={() => setDetailId(null)}
          onEdit={(t) => {
            setDetailId(null);
            openEdit(t);
          }}
        />
      </MountOnOpen>
    </PageShell>
  );
}
