import * as React from "react";
import { Badge } from "@wavenexa/ui";
import { DataTable, MemberPicker, TimeAgo, UserCell, formatDateTime, humanize, useListState, type DataTableColumn } from "@/shared";
import { useLoginHistory } from "@/features/foundation/security/services/api";
import type { LoginEvent } from "@/features/foundation/security/models/types";

/** Successful and failed sign-ins by the organization's members. */
export function LoginHistoryTab() {
  const list = useListState({ pageSize: 25 });
  const { data, isLoading, isFetching, error, refetch } = useLoginHistory(list.query);

  const columns: DataTableColumn<LoginEvent>[] = [
    {
      id: "user",
      header: "Member",
      cell: (e) => (e.user ? <UserCell user={e.user} /> : <span className="text-sm">{e.email ?? "Unknown account"}</span>),
    },
    {
      id: "status",
      header: "Result",
      cell: (e) =>
        e.success ? (
          <Badge variant="success" size="sm" dot>
            Signed in
          </Badge>
        ) : (
          <div className="grid gap-0.5">
            <Badge variant="destructive" size="sm" dot>
              Failed
            </Badge>
            {e.reason && <span className="text-xs text-muted-foreground">{humanize(e.reason)}</span>}
          </div>
        ),
    },
    { id: "method", header: "Method", cell: (e) => <span className="text-sm">{e.method ? humanize(e.method) : "—"}</span>, hideOnMobile: true },
    { id: "device", header: "Device", cell: (e) => <span className="text-sm">{e.deviceLabel ?? "—"}</span>, hideOnMobile: true },
    { id: "ip", header: "IP address", cell: (e) => <span className="font-mono text-xs">{e.ip ?? "—"}</span> },
    {
      id: "createdAt",
      header: "When",
      cell: (e) => (
        <span title={formatDateTime(e.createdAt)}>
          <TimeAgo value={e.createdAt} className="text-sm" />
        </span>
      ),
    },
  ];

  return (
    <DataTable
      label="Login history"
      columns={columns}
      rows={data?.items}
      total={data?.total}
      pageCount={data?.pageCount}
      getRowId={(e) => e.id}
      state={list.state}
      onStateChange={list.set}
      loading={isLoading}
      fetching={isFetching}
      error={error}
      onRetry={() => refetch()}
      searchPlaceholder="Search IP or email"
      filters={[
        {
          id: "status",
          label: "Results",
          options: [
            { value: "success", label: "Successful" },
            { value: "failed", label: "Failed" },
          ],
        },
      ]}
      toolbar={
        <div className="w-full sm:w-64">
          <MemberPicker value={(list.state.userId as string | undefined) ?? null} onChange={(userId) => list.set({ userId: userId ?? undefined })} placeholder="All members" />
        </div>
      }
      emptyState={<p className="p-8 text-center text-sm text-muted-foreground">No sign-ins recorded yet.</p>}
    />
  );
}
