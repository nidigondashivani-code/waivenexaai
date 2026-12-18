import * as React from "react";
import { Button } from "@wavenexa/ui";
import { Eye, Network, Pencil, Plus, Trash2 } from "lucide-react";
import { MountOnOpen } from "@/shared/views/components/lazy";
import { DataTable, PageShell, TimeAgo, UserCell, useActionParam, useCan, useConfirm, useIdParam, useListState, type DataTableColumn, lazyOverlay } from "@/shared";
import { useDepartmentMutations, useDepartments } from "@/features/organization/departments/services/api";
import type { Department } from "@/features/organization/departments/models/types";

const DepartmentFormDrawer = lazyOverlay(() => import("@/features/organization/departments/views/components/department-form").then((m) => m.DepartmentFormDrawer), (p) => p.open);
const DepartmentDetailSheet = lazyOverlay(() => import("@/features/organization/departments/views/components/department-detail").then((m) => m.DepartmentDetailSheet), (p) => !!p.id);

/**
 * Departments — the reference Foundation module screen: server-side DataTable (search, sort,
 * pagination), create/edit drawer, detail drawer with member management, confirm-to-delete,
 * permission-aware actions and `?action=create` / `?id=` deep links.
 */
export function DepartmentsPage() {
  const list = useListState({ sort: "name", order: "asc" });
  const { data, isLoading, isFetching, error, refetch } = useDepartments(list.query);
  const { remove } = useDepartmentMutations();
  const confirm = useConfirm();
  const canCreate = useCan("department:create");
  const canUpdate = useCan("department:update");
  const canDelete = useCan("department:delete");
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Department | null>(null);
  const [detailId, setDetailId] = useIdParam();

  const openCreate = React.useCallback(() => {
    setEditing(null);
    setFormOpen(true);
  }, []);
  const openEdit = (d: Department) => {
    setEditing(d);
    setFormOpen(true);
  };
  useActionParam("create", openCreate);

  const columns: DataTableColumn<Department>[] = [
    {
      id: "name",
      header: "Department",
      sortField: "name",
      cell: (d) => (
        <div className="min-w-0">
          <p className="truncate font-semibold">{d.name}</p>
          {d.description && <p className="truncate text-xs text-muted-foreground">{d.description}</p>}
        </div>
      ),
    },
    { id: "head", header: "Head", cell: (d) => <UserCell user={d.head} />, hideOnMobile: true },
    { id: "members", header: "Members", cell: (d) => d.memberCount, className: "tabular-nums" },
    { id: "teams", header: "Teams", cell: (d) => d.teamCount, className: "tabular-nums", hideOnMobile: true },
    { id: "updatedAt", header: "Updated", sortField: "updatedAt", cell: (d) => <TimeAgo value={d.updatedAt} />, hideOnMobile: true },
  ];

  return (
    <PageShell
      title="Departments"
      description="Organize people by function. Departments have a head, members and teams."
      icon={<Network />}
      permission="department:read"
      actions={
        canCreate && (
          <Button leftIcon={<Plus />} onClick={openCreate}>
            New department
          </Button>
        )
      }
    >
      <DataTable
        label="Departments"
        columns={columns}
        rows={data?.items}
        total={data?.total}
        pageCount={data?.pageCount}
        getRowId={(d) => d.id}
        state={list.state}
        onStateChange={list.set}
        onSort={list.toggleSort}
        loading={isLoading}
        fetching={isFetching}
        error={error}
        onRetry={() => refetch()}
        searchPlaceholder="Search departments"
        onRowClick={(d) => setDetailId(d.id)}
        rowActions={[
          { label: "View", icon: <Eye />, onSelect: (d) => setDetailId(d.id) },
          { label: "Edit", icon: <Pencil />, onSelect: openEdit, hidden: () => !canUpdate },
          {
            label: "Delete",
            icon: <Trash2 />,
            destructive: true,
            separator: true,
            hidden: () => !canDelete,
            onSelect: (d) =>
              confirm({
                title: `Delete ${d.name}?`,
                description: "Its members stay in the organization, unassigned. Its teams are detached from it.",
                confirmLabel: "Delete department",
                destructive: true,
                onConfirm: () => remove.mutateAsync(d),
              }),
          },
        ]}
        emptyState={
          <div className="grid justify-items-center gap-3 py-10 text-center">
            <Network className="size-8 text-muted-foreground" aria-hidden />
            <p className="font-semibold">{list.state.search ? "No departments match your search" : "No departments yet"}</p>
            {canCreate && !list.state.search && (
              <Button size="sm" leftIcon={<Plus />} onClick={openCreate}>
                Create your first department
              </Button>
            )}
          </div>
        }
      />
      <DepartmentFormDrawer open={formOpen} onOpenChange={setFormOpen} department={editing} />
      <MountOnOpen open={!!detailId}>
        <DepartmentDetailSheet
          id={detailId}
          onClose={() => setDetailId(null)}
          onEdit={(d) => {
            setDetailId(null);
            openEdit(d);
          }}
        />
      </MountOnOpen>
    </PageShell>
  );
}
