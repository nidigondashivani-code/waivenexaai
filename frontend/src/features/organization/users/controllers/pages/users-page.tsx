import * as React from "react";
import { useSearchParams, dynamic } from "@/shared/controllers/router";
import { Badge, Button, toast } from "@wavenexa/ui";
import { Download, Eye, FileUp, MailPlus, Pencil, Trash2, UserCheck, UserPlus, Users, UserX } from "lucide-react";
import {
  DataTable,
  PageShell,
  StatWidget,
  StatusBadge,
  TimeAgo,
  UserCell,
  formatDate,
  useActionParam,
  useCan,
  useConfirm,
  useIdParam,
  useListState,
  useOrg,
  type DataTableColumn,
  type DataTableFilter,
} from "@/shared";
import { MountOnOpen } from "@/shared/views/components/lazy";
import { ROLE_LABELS } from "@/shared/models/types";
import { useExportUsers, useUserFilterOptions, useUserMutations, useUsers } from "@/features/organization/users/services/api";
import { ROLE_BADGE, ROLE_ORDER, canManageRole } from "@/features/organization/users/models/constants/roles";
import type { Member } from "@/features/organization/users/models/types";

// On-demand overlays: each chunk downloads the first time it opens (the three forms share one).
const STATUSES = ["ACTIVE", "INVITED", "DEACTIVATED"];

const ImportUsersDialog = dynamic(() => import("@/features/organization/users/views/components/import-dialog").then((m) => m.ImportUsersDialog), { loading: () => null });
const UserDetailSheet = dynamic(() => import("@/features/organization/users/views/components/user-detail").then((m) => m.UserDetailSheet), { loading: () => null });
const CreateUserDrawer = dynamic(() => import("@/features/organization/users/views/components/user-forms").then((m) => m.CreateUserDrawer), { loading: () => null });
const EditUserDrawer = dynamic(() => import("@/features/organization/users/views/components/user-forms").then((m) => m.EditUserDrawer), { loading: () => null });
const InviteUserDialog = dynamic(() => import("@/features/organization/users/views/components/user-forms").then((m) => m.InviteUserDialog), { loading: () => null });

/** CSV of the selected rows (bulk export), built in the browser from what is on screen. */
function downloadSelected(rows: Member[]) {
  const esc = (v: unknown) => {
    let s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ["Name", "Email", "Phone", "Job title", "Role", "Custom roles", "Department", "Teams", "Status", "Last login", "Added"];
  const lines = rows.map((m) =>
    [m.name, m.email, m.phone, m.jobTitle, m.roleName, m.customRoles.map((r) => r.name).join("; "), m.department?.name, m.teams.map((t) => t.name).join("; "), m.status, m.lastLoginAt, m.createdAt]
      .map(esc)
      .join(","),
  );
  const url = URL.createObjectURL(new Blob([`﻿${[header.join(","), ...lines].join("\r\n")}\r\n`], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `members-selected-${new Date().toISOString().slice(0, 10)}.csv` });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function StatusCounts() {
  const active = useUsers({ page: 1, pageSize: 1, status: "ACTIVE" });
  const invited = useUsers({ page: 1, pageSize: 1, status: "INVITED" });
  const deactivated = useUsers({ page: 1, pageSize: 1, status: "DEACTIVATED" });
  const value = (q: typeof active) => (q.data ? q.data.total.toLocaleString() : "—");
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <StatWidget label="Active" value={value(active)} icon={<UserCheck />} tone="success" hint="Members with access" />
      <StatWidget label="Invited" value={value(invited)} icon={<MailPlus />} tone="info" hint="Waiting to accept" />
      <StatWidget label="Deactivated" value={value(deactivated)} icon={<UserX />} tone="neutral" hint="Seat kept, no access" />
    </div>
  );
}

/**
 * Users: the member directory with server-side search, filters, sort and pagination; invite
 * (`?action=invite`), create (`?action=create`), detail drawer (`?id=`), edit, role changes, bulk
 * deactivate / export, CSV import and export.
 */
export function UsersPage() {
  // `?status=INVITED` (from notifications and the dashboard) opens the list already filtered.
  const status = useSearchParams().get("status");
  const list = useListState({ sort: "name", order: "asc", ...(status && STATUSES.includes(status) ? { status } : {}) });
  const { data, isLoading, isFetching, error, refetch } = useUsers(list.query);
  const m = useUserMutations();
  const exportUsers = useExportUsers();
  const options = useUserFilterOptions();
  const confirm = useConfirm();
  const { role: myRole, organization } = useOrg();
  const canInvite = useCan("member:invite");
  const canUpdate = useCan("member:update");
  const canRemove = useCan("member:remove");
  const canExport = useCan("member:export");
  const canImport = useCan("member:import", "member:invite");

  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [importOpen, setImportOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Member | null>(null);
  const [detailId, setDetailId] = useIdParam();

  const openInvite = React.useCallback(() => setInviteOpen(true), []);
  const openCreate = React.useCallback(() => setCreateOpen(true), []);
  useActionParam("invite", openInvite);
  useActionParam("create", openCreate);

  const filters: DataTableFilter[] = [
    {
      id: "status",
      label: "Statuses",
      options: [
        { value: "ACTIVE", label: "Active" },
        { value: "INVITED", label: "Invited" },
        { value: "DEACTIVATED", label: "Deactivated" },
      ],
    },
    { id: "role", label: "Roles", options: ROLE_ORDER.map((r) => ({ value: r, label: ROLE_LABELS[r] })) },
    ...(options.departments.length ? [{ id: "departmentId", label: "Departments", options: options.departments }] : []),
    ...(options.teams.length ? [{ id: "teamId", label: "Teams", options: options.teams }] : []),
    ...(options.customRoles.length ? [{ id: "customRoleId", label: "Custom roles", options: options.customRoles }] : []),
  ];

  const deactivateMany = (rows: Member[]) => {
    const eligible = rows.filter((r) => r.status === "ACTIVE");
    if (eligible.length === 0) {
      toast.info("None of the selected people are active.");
      return;
    }
    confirm({
      title: `Deactivate ${eligible.length} ${eligible.length === 1 ? "person" : "people"}?`,
      description: `They keep their seats but lose access to ${organization.name} until reactivated.`,
      confirmLabel: "Deactivate",
      destructive: true,
      onConfirm: async () => {
        const { results } = await m.bulkDeactivate.mutateAsync(eligible.map((r) => r.id));
        const failed = results.filter((r) => !r.ok);
        if (failed.length === 0) toast.success(`${results.length} deactivated`);
        else
          toast.warning(`${results.length - failed.length} deactivated, ${failed.length} skipped`, {
            description: [...new Set(failed.map((f) => f.message))].join(" · "),
          });
      },
    });
  };

  const columns: DataTableColumn<Member>[] = [
    {
      id: "name",
      header: "Name",
      sortField: "name",
      cell: (u) => <UserCell user={u} subtitle={u.jobTitle ? `${u.email} · ${u.jobTitle}` : u.email} />,
    },
    {
      id: "role",
      header: "Role",
      sortField: "role",
      cell: (u) => (
        <div className="flex flex-wrap items-center gap-1">
          <Badge variant={ROLE_BADGE[u.role]} size="sm">
            {u.roleName}
          </Badge>
          {u.customRoles.slice(0, 2).map((r) => (
            <Badge key={r.id} variant="outline" size="sm" style={{ borderColor: r.color, color: r.color }}>
              {r.name}
            </Badge>
          ))}
          {u.customRoles.length > 2 && <span className="text-xs text-muted-foreground">+{u.customRoles.length - 2}</span>}
        </div>
      ),
    },
    { id: "department", header: "Department", hideOnMobile: true, cell: (u) => u.department?.name ?? <span className="text-muted-foreground">—</span> },
    {
      id: "teams",
      header: "Teams",
      hideOnMobile: true,
      cell: (u) =>
        u.teams.length ? (
          <span className="text-sm" title={u.teams.map((t) => t.name).join(", ")}>
            {u.teams[0]!.name}
            {u.teams.length > 1 && <span className="text-muted-foreground"> +{u.teams.length - 1}</span>}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    { id: "status", header: "Status", sortField: "status", cell: (u) => <StatusBadge status={u.status} /> },
    { id: "lastLoginAt", header: "Last sign-in", sortField: "lastLoginAt", hideOnMobile: true, cell: (u) => <TimeAgo value={u.lastLoginAt} /> },
    { id: "createdAt", header: "Added", sortField: "createdAt", hideOnMobile: true, cell: (u) => <span className="text-sm text-muted-foreground">{formatDate(u.createdAt)}</span> },
  ];

  const manageable = (u: Member) => canManageRole(myRole, u.role);

  return (
    <PageShell
      title="Users"
      description={canInvite ? "Invite employees and managers, and choose the department each person works in." : "View people in your organization."}
      icon={<Users />}
      permission="member:read"
      actions={
        canInvite && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" leftIcon={<UserPlus />} onClick={openCreate}>
              Create user
            </Button>
            <Button leftIcon={<MailPlus />} onClick={openInvite}>
              Invite people
            </Button>
          </div>
        )
      }
    >
      <StatusCounts />
      <DataTable
        label="Users"
        columns={columns}
        rows={data?.items}
        total={data?.total}
        pageCount={data?.pageCount}
        getRowId={(u) => u.id}
        state={list.state}
        onStateChange={list.set}
        onSort={list.toggleSort}
        loading={isLoading}
        fetching={isFetching}
        error={error}
        onRetry={() => refetch()}
        searchPlaceholder="Search name or email"
        filters={filters}
        onExport={
          canExport
            ? () => exportUsers(list.query).catch((e: Error) => toast.error(e.message || "Export failed"))
            : undefined
        }
        toolbar={
          canImport && (
            <Button variant="outline" size="sm" leftIcon={<FileUp />} onClick={() => setImportOpen(true)}>
              Import
            </Button>
          )
        }
        onRowClick={(u) => setDetailId(u.id)}
        bulkActions={[
          ...(canUpdate ? [{ label: "Deactivate", icon: <UserX />, destructive: true, onSelect: deactivateMany }] : []),
          ...(canExport ? [{ label: "Export selected", icon: <Download />, onSelect: downloadSelected }] : []),
        ]}
        rowActions={[
          { label: "View", icon: <Eye />, onSelect: (u) => setDetailId(u.id) },
          { label: "Edit", icon: <Pencil />, onSelect: setEditing, hidden: (u) => !canUpdate || !manageable(u) },
          { label: "Resend invitation", icon: <MailPlus />, onSelect: (u) => m.resendInvite.mutate(u), hidden: (u) => !canInvite || u.status !== "INVITED" || !manageable(u) },
          { label: "Reactivate", icon: <UserCheck />, onSelect: (u) => m.reactivate.mutate(u), hidden: (u) => !canUpdate || u.status !== "DEACTIVATED" || !manageable(u) },
          {
            label: "Deactivate",
            icon: <UserX />,
            separator: true,
            hidden: (u) => !canUpdate || u.status !== "ACTIVE" || !manageable(u),
            onSelect: (u) =>
              confirm({
                title: `Deactivate ${u.name}?`,
                description: `They keep their seat but can no longer access ${organization.name}.`,
                confirmLabel: "Deactivate",
                destructive: true,
                onConfirm: () => m.deactivate.mutateAsync(u),
              }),
          },
          {
            label: "Revoke invitation",
            icon: <Trash2 />,
            destructive: true,
            hidden: (u) => !canInvite || u.status !== "INVITED" || !manageable(u),
            onSelect: (u) =>
              confirm({
                title: `Revoke the invitation for ${u.email}?`,
                description: "The link stops working and the pending seat is removed.",
                confirmLabel: "Revoke invitation",
                destructive: true,
                onConfirm: () => m.revokeInvite.mutateAsync(u),
              }),
          },
          {
            label: "Remove",
            icon: <Trash2 />,
            destructive: true,
            hidden: (u) => !canRemove || u.status === "INVITED" || !manageable(u),
            onSelect: (u) =>
              confirm({
                title: `Remove ${u.name} from ${organization.name}?`,
                description: "They lose access, and their team, role and workspace assignments here are removed. Their account itself is kept.",
                confirmLabel: "Remove user",
                destructive: true,
                typeToConfirm: u.email,
                onConfirm: () => m.remove.mutateAsync(u),
              }),
          },
        ]}
        emptyState={
          <div className="grid justify-items-center gap-3 py-10 text-center">
            <Users className="size-8 text-muted-foreground" aria-hidden />
            <p className="font-semibold">It&apos;s just you so far</p>
            <p className="max-w-sm text-sm text-muted-foreground">Invite your team by email, create accounts for them, or import a CSV.</p>
            {canInvite && (
              <Button size="sm" leftIcon={<MailPlus />} onClick={openInvite}>
                Invite people
              </Button>
            )}
          </div>
        }
      />
      <MountOnOpen open={canInvite && inviteOpen}>
        <InviteUserDialog open={inviteOpen} onOpenChange={setInviteOpen} />
      </MountOnOpen>
      <MountOnOpen open={canInvite && createOpen}>
        <CreateUserDrawer open={createOpen} onOpenChange={setCreateOpen} />
      </MountOnOpen>
      <MountOnOpen open={!!editing}>
        <EditUserDrawer member={editing} onOpenChange={(o) => !o && setEditing(null)} />
      </MountOnOpen>
      <MountOnOpen open={canImport && importOpen}>
        <ImportUsersDialog open={importOpen} onOpenChange={setImportOpen} />
      </MountOnOpen>
      <MountOnOpen open={!!detailId}>
        <UserDetailSheet
          id={detailId}
          onClose={() => setDetailId(null)}
          onEdit={(u) => {
            setDetailId(null);
            setEditing(u);
          }}
        />
      </MountOnOpen>
    </PageShell>
  );
}
