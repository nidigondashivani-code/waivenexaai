import * as React from "react";
import { Button, Input } from "@wavenexa/ui";
import { Download, Eye, ScrollText } from "lucide-react";
import { MountOnOpen } from "@/shared/views/components/lazy";
import { Can, DataTable, PageShell, TimeAgo, useIdParam, useListState, type DataTableColumn, lazyOverlay } from "@/shared";
import { useCsvExport } from "@/features/foundation/activity/services/api";
import { ActorCell } from "@/features/foundation/activity/views/components/actor-cell";
import { LogFilterBar } from "@/features/foundation/activity/views/components/log-filter-bar";
import { LogPagination } from "@/features/foundation/activity/views/components/log-pagination";
import { useAuditFacets, useAuditLog } from "@/features/foundation/audit/services/api";
import type { AuditEntry } from "@/features/foundation/audit/models/types";
import { AUDIT_ACTION_LABELS, AuditActionBadge, humanModule } from "@/features/foundation/audit/views/components/audit-action";

const AuditDetailSheet = lazyOverlay(() => import("@/features/foundation/audit/views/components/audit-detail").then((m) => m.AuditDetailSheet), (p) => !!p.id);

const FILTER_KEYS = ["module", "entityType", "action", "actorUserId", "entityId", "from", "to"] as const;

/**
 * Audit logs: every recorded data change with who, when, where and the old and new values.
 * Filters by module, entity type, action, user, record and date; CSV export; diff viewer.
 */
export function AuditPage() {
  const list = useListState({ pageSize: 25, order: "desc" });
  const { data, isLoading, isFetching, error, refetch } = useAuditLog(list.query);
  const facets = useAuditFacets();
  const exporter = useCsvExport("/audit/export", "audit-log.csv");
  const [detailId, setDetailId] = useIdParam();
  const s = list.state;
  const active = !!s.search || FILTER_KEYS.some((k) => !!s[k]);
  const reset = () => list.set({ search: "", ...Object.fromEntries(FILTER_KEYS.map((k) => [k, undefined])) });
  const entityId = (s.entityId as string | undefined) ?? "";

  const columns: DataTableColumn<AuditEntry>[] = [
    { id: "time", header: "Time", cell: (e) => <TimeAgo value={e.createdAt} className="whitespace-nowrap text-sm" />, className: "w-32" },
    { id: "actor", header: "User", cell: (e) => <ActorCell actor={e.actor} /> },
    { id: "action", header: "Action", cell: (e) => <AuditActionBadge action={e.action} /> },
    {
      id: "entity",
      header: "Record",
      cell: (e) => (
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{e.entityType}</p>
          <p className="truncate text-xs text-muted-foreground">{humanModule(e.module)}</p>
        </div>
      ),
    },
    {
      id: "fields",
      header: "Changed fields",
      hideOnMobile: true,
      cell: (e) => (
        <div className="flex max-w-xs flex-wrap gap-1">
          {e.changedFields.slice(0, 4).map((f) => (
            <code key={f} className="rounded bg-muted px-1.5 py-0.5 font-mono text-2xs">
              {f}
            </code>
          ))}
          {e.changedFields.length > 4 && <span className="text-2xs text-muted-foreground">+{e.changedFields.length - 4}</span>}
        </div>
      ),
    },
    { id: "ip", header: "IP / browser", hideOnMobile: true, cell: (e) => <div className="text-xs"><p className="font-mono">{e.ip ?? "—"}</p><p className="text-muted-foreground">{e.browser ?? ""}</p></div> },
  ];

  return (
    <PageShell
      title="Audit logs"
      description="Every data change, with the old and new values, who made it and from where."
      icon={<ScrollText />}
      permission="audit:read"
      actions={
        <Can permission="audit:export">
          <Button
            variant="outline"
            leftIcon={<Download />}
            loading={exporter.pending}
            onClick={() => {
              const { page: _p, pageSize: _ps, ...rest } = list.query;
              exporter.run(rest);
            }}
          >
            Export CSV
          </Button>
        </Can>
      }
    >
      <LogFilterBar
        search={s.search}
        onSearch={(search) => list.set({ search })}
        searchPlaceholder="Search records, users, request IDs"
        selects={[
          { id: "module", label: "Modules", value: s.module as string | undefined, options: (facets.data?.modules ?? []).map((m) => ({ value: m, label: humanModule(m) })) },
          { id: "entityType", label: "Entity types", value: s.entityType as string | undefined, options: (facets.data?.entityTypes ?? []).map((t) => ({ value: t, label: t })) },
          {
            id: "action",
            label: "Actions",
            value: s.action as string | undefined,
            className: "lg:w-36",
            options: (["CREATE", "UPDATE", "DELETE"] as const).map((a) => ({ value: a, label: AUDIT_ACTION_LABELS[a] })),
          },
        ]}
        onSelect={(id, value) => list.set({ [id]: value })}
        actorUserId={s.actorUserId as string | undefined}
        onActor={(actorUserId) => list.set({ actorUserId })}
        from={s.from as string | undefined}
        to={s.to as string | undefined}
        onRange={(r) => list.set({ from: r.from, to: r.to })}
        active={active}
        onReset={reset}
        fetching={isFetching && !isLoading}
      >
        <EntityIdFilter value={entityId} onChange={(v) => list.set({ entityId: v || undefined })} />
      </LogFilterBar>

      <DataTable
        label="Audit log"
        columns={columns}
        rows={data?.items}
        getRowId={(e) => e.id}
        loading={isLoading}
        fetching={isFetching}
        error={error}
        onRetry={() => refetch()}
        onRowClick={(e) => setDetailId(e.id)}
        rowActions={[
          { label: "View changes", icon: <Eye />, onSelect: (e) => setDetailId(e.id) },
          { label: "Record history", icon: <ScrollText />, onSelect: (e) => list.set({ entityId: e.entityId }) },
        ]}
        emptyState={
          <div className="grid justify-items-center gap-2 py-12 text-center">
            <ScrollText className="size-8 text-muted-foreground" aria-hidden />
            <p className="font-semibold">{active ? "No changes match these filters" : "No changes recorded yet"}</p>
            <p className="max-w-sm text-sm text-muted-foreground">{active ? "Try a wider date range or clear the filters." : "Creating, editing or deleting anything in the organization is recorded here."}</p>
          </div>
        }
      />
      {data && <LogPagination page={data.page} pageSize={data.pageSize} total={data.total} pageCount={data.pageCount} onChange={list.set} />}
      <MountOnOpen open={!!detailId}>
        <AuditDetailSheet
          id={detailId}
          onClose={() => setDetailId(null)}
          onShowHistory={(id) => {
            setDetailId(null);
            list.set({ entityId: id });
          }}
        />
      </MountOnOpen>
    </PageShell>
  );
}

/** Record id filter, applied on blur / Enter so typing doesn't fire a request per keystroke. */
function EntityIdFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [draft, setDraft] = React.useState(value);
  React.useEffect(() => setDraft(value), [value]);
  const commit = () => draft.trim() !== value && onChange(draft.trim());
  return (
    <Input
      size="sm"
      className="font-mono lg:w-60"
      placeholder="Record ID"
      aria-label="Filter by record ID"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
    />
  );
}
