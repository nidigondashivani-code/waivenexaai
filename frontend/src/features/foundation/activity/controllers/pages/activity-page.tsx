import * as React from "react";
import { Button, Tabs, TabsList, TabsTrigger } from "@wavenexa/ui";
import { Activity, Download, Eye, LayoutList, ListTree } from "lucide-react";
import { Can, DataTable, ErrorState, PageShell, TimeAgo, useIdParam, useListState, type DataTableColumn, lazyOverlay } from "@/shared";
import { useActivity, useActivityFacets, useCsvExport } from "@/features/foundation/activity/services/api";
import type { ActivityEntry } from "@/features/foundation/activity/models/types";
import { ActivityTimeline } from "@/features/foundation/activity/views/components/activity-timeline";
import { ActorCell } from "@/features/foundation/activity/views/components/actor-cell";
import { CATEGORY_META, CategoryBadge } from "@/features/foundation/activity/views/components/category";
import { LogFilterBar } from "@/features/foundation/activity/views/components/log-filter-bar";
import { LogPagination } from "@/features/foundation/activity/views/components/log-pagination";

const ActivityDetailSheet = lazyOverlay(() => import("@/features/foundation/activity/views/components/activity-detail").then((m) => m.ActivityDetailSheet), (p) => !!p.id);

const FILTER_KEYS = ["category", "action", "actorUserId", "from", "to"] as const;

/**
 * Activity logs: everything that happened in the organization (sign-ins, user actions,
 * organization changes, API and system events) as a timeline or a table, with filters,
 * pagination, entry details and CSV export.
 */
export function ActivityPage() {
  const list = useListState({ pageSize: 25, order: "desc" });
  const [view, setView] = React.useState<"timeline" | "table">("timeline");
  const { data, isLoading, isFetching, error, refetch } = useActivity(list.query);
  const facets = useActivityFacets();
  const exporter = useCsvExport("/activity/export", "activity.csv");
  const [detailId, setDetailId] = useIdParam();

  const s = list.state;
  const active = !!s.search || FILTER_KEYS.some((k) => !!s[k]);
  const reset = () => list.set({ search: "", ...Object.fromEntries(FILTER_KEYS.map((k) => [k, undefined])) });
  const exportQuery = () => {
    const { page: _p, pageSize: _ps, ...rest } = list.query;
    return rest;
  };

  const columns: DataTableColumn<ActivityEntry>[] = [
    { id: "time", header: "Time", cell: (e) => <TimeAgo value={e.createdAt} className="whitespace-nowrap text-sm" />, className: "w-32" },
    { id: "actor", header: "User", cell: (e) => <ActorCell actor={e.actor} /> },
    {
      id: "event",
      header: "Event",
      cell: (e) => (
        <div className="min-w-0">
          <p className="truncate text-sm">{e.description}</p>
          <p className="truncate font-mono text-2xs text-muted-foreground">{e.action}</p>
        </div>
      ),
    },
    { id: "category", header: "Category", cell: (e) => <CategoryBadge category={e.category} />, hideOnMobile: true },
    { id: "ip", header: "IP / browser", cell: (e) => <div className="text-xs"><p className="font-mono">{e.ip ?? "—"}</p><p className="text-muted-foreground">{e.browser ?? ""}</p></div>, hideOnMobile: true },
  ];

  const empty = (
    <div className="grid justify-items-center gap-2 py-12 text-center">
      <Activity className="size-8 text-muted-foreground" aria-hidden />
      <p className="font-semibold">{active ? "No activity matches these filters" : "No activity yet"}</p>
      <p className="max-w-sm text-sm text-muted-foreground">
        {active ? "Try a wider date range or clear the filters." : "Sign-ins, changes and API events will appear here as they happen."}
      </p>
    </div>
  );

  return (
    <PageShell
      title="Activity logs"
      description="Logins, user actions, organization changes, API calls and system events."
      icon={<Activity />}
      permission="activity:read"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Tabs value={view} onValueChange={(v) => setView(v as "timeline" | "table")}>
            <TabsList aria-label="View">
              <TabsTrigger value="timeline">
                <ListTree className="size-4" aria-hidden /> Timeline
              </TabsTrigger>
              <TabsTrigger value="table">
                <LayoutList className="size-4" aria-hidden /> Table
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <Can permission="activity:export">
            <Button variant="outline" leftIcon={<Download />} loading={exporter.pending} onClick={() => exporter.run(exportQuery())}>
              Export CSV
            </Button>
          </Can>
        </div>
      }
    >
      <LogFilterBar
        search={s.search}
        onSearch={(search) => list.set({ search })}
        searchPlaceholder="Search descriptions, users, IPs"
        selects={[
          {
            id: "category",
            label: "Categories",
            value: s.category as string | undefined,
            options: (facets.data?.categories ?? Object.entries(CATEGORY_META).map(([value, m]) => ({ value, label: m.label }))).map((c) => ({ value: c.value, label: c.label })),
          },
          {
            id: "action",
            label: "Actions",
            value: s.action as string | undefined,
            className: "lg:w-56",
            options: (facets.data?.actions ?? []).map((a) => ({ value: a.value, label: a.label, group: a.group })),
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
      />

      {error && !data ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : view === "timeline" ? (
        <ActivityTimeline items={data?.items} loading={isLoading} fetching={isFetching && !isLoading} onOpen={(e) => setDetailId(e.id)} empty={<div className="rounded-2xl border border-dashed border-border">{empty}</div>} />
      ) : (
        <DataTable
          label="Activity"
          columns={columns}
          rows={data?.items}
          getRowId={(e) => e.id}
          loading={isLoading}
          fetching={isFetching}
          error={error}
          onRetry={() => refetch()}
          onRowClick={(e) => setDetailId(e.id)}
          rowActions={[{ label: "View details", icon: <Eye />, onSelect: (e) => setDetailId(e.id) }]}
          emptyState={empty}
        />
      )}

      {data && <LogPagination page={data.page} pageSize={data.pageSize} total={data.total} pageCount={data.pageCount} onChange={list.set} />}
      <ActivityDetailSheet id={detailId} onClose={() => setDetailId(null)} />
    </PageShell>
  );
}
