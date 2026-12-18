import { branding } from "@/config/branding";
import * as React from "react";
import { Alert, Badge } from "@wavenexa/ui";
import { LogOut, Monitor, Smartphone, Tablet, UserX } from "lucide-react";
import { DataTable, MemberPicker, TimeAgo, UserCell, useCan, useConfirm, useListState, type DataTableColumn, type RowAction } from "@/shared";
import { useMemberSessions, useSecurityMutations } from "@/features/foundation/security/services/api";
import type { MemberSession } from "@/features/foundation/security/models/types";

const DeviceIcon = ({ device }: { device: MemberSession["device"] }) => {
  const Icon = device === "mobile" ? Smartphone : device === "tablet" ? Tablet : Monitor;
  return <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />;
};

/** Every signed-in session of the organization's members, with sign-out controls. */
export function SessionsTab() {
  const list = useListState({ pageSize: 25 });
  const { data, isLoading, isFetching, error, refetch } = useMemberSessions(list.query);
  const canManage = useCan("security:manage");
  const confirm = useConfirm();
  const { revokeSession, revokeAllForUser } = useSecurityMutations();

  const columns: DataTableColumn<MemberSession>[] = [
    {
      id: "user",
      header: "Member",
      cell: (s) => (
        <div className="flex items-center gap-2">
          <UserCell user={s.user} />
          {s.current && (
            <Badge variant="success" size="sm">
              This session
            </Badge>
          )}
        </div>
      ),
    },
    {
      id: "device",
      header: "Device",
      cell: (s) => (
        <div className="flex items-center gap-2 text-sm">
          <DeviceIcon device={s.device} />
          <span className="truncate">{s.deviceLabel}</span>
        </div>
      ),
    },
    { id: "ip", header: "IP address", cell: (s) => <span className="font-mono text-xs">{s.ip ?? "—"}</span>, hideOnMobile: true },
    { id: "lastUsedAt", header: "Last active", cell: (s) => <TimeAgo value={s.lastUsedAt} className="text-sm" /> },
    { id: "createdAt", header: "Signed in", cell: (s) => <TimeAgo value={s.createdAt} className="text-sm" />, hideOnMobile: true },
    { id: "expiresAt", header: "Expires", cell: (s) => <TimeAgo value={s.expiresAt} className="text-sm" />, hideOnMobile: true },
  ];

  const actions: RowAction<MemberSession>[] = canManage
    ? [
        {
          label: "Sign out this session",
          icon: <LogOut />,
          hidden: (s) => s.current,
          onSelect: (s) =>
            confirm({
              title: "Sign out this session?",
              description: `${s.user?.name ?? "This member"} will be signed out on ${s.deviceLabel} and needs to sign in again there.`,
              confirmLabel: "Sign out",
              destructive: true,
              onConfirm: () => revokeSession.mutateAsync(s),
            }),
        },
        {
          label: "Sign out all their sessions",
          icon: <UserX />,
          destructive: true,
          separator: true,
          hidden: (s) => !s.user,
          onSelect: (s) =>
            confirm({
              title: `Sign ${s.user!.name} out everywhere?`,
              description: s.current
                ? "Every other session of yours will be signed out. This session stays signed in."
                : `Every session of ${s.user!.name} on every device will be signed out.`,
              confirmLabel: "Sign out everywhere",
              destructive: true,
              onConfirm: () => revokeAllForUser.mutateAsync({ userId: s.user!.id, name: s.user!.name }),
            }),
        },
      ]
    : [];

  return (
    <div className="grid gap-4">
      <Alert variant="neutral" title="Sessions belong to the person, not the organization">
        A {branding.name} session covers every organization its owner belongs to, so signing a member out here signs them out everywhere.
        You can only manage members whose role is not higher than yours.
      </Alert>
      <DataTable
        label="Member sessions"
        columns={columns}
        rows={data?.items}
        total={data?.total}
        pageCount={data?.pageCount}
        getRowId={(s) => s.id}
        state={list.state}
        onStateChange={list.set}
        loading={isLoading}
        fetching={isFetching}
        error={error}
        onRetry={() => refetch()}
        searchPlaceholder="Search IP or browser"
        toolbar={
          <div className="w-full sm:w-64">
            <MemberPicker
              value={(list.state.userId as string | undefined) ?? null}
              onChange={(userId) => list.set({ userId: userId ?? undefined })}
              placeholder="All members"
            />
          </div>
        }
        rowActions={actions}
        emptyState={<p className="p-8 text-center text-sm text-muted-foreground">No active sessions.</p>}
      />
    </div>
  );
}
