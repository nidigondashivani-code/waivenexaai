import SupportInsights from "./SupportInsights";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Image as ImageIcon, Mail, RefreshCw, Search, Building2, Globe } from "lucide-react";
import { Button, Card, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input, Skeleton, cn } from "@wavenexa/ui";
import { request } from "@/services/api/client";
import type { Details, Ticket, TicketListResponse } from "./api";

const path = "/support/tickets";
export const SUPPORT_TICKETS_QUERY_KEY = ["platform", "support-tickets"] as const;

type StatusFilter = "ALL" | "OPEN" | "IN_PROGRESS" | "RESOLVED";

const STATUS_META: Record<Ticket["status"], { label: string; dot: string; badge: string }> = {
  OPEN: {
    label: "Open",
    dot: "bg-emerald-500",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  IN_PROGRESS: {
    label: "In progress",
    dot: "bg-sky-500",
    badge: "border-sky-200 bg-sky-50 text-sky-700",
  },
  RESOLVED: {
    label: "Resolved",
    dot: "bg-slate-400",
    badge: "border-slate-200 bg-slate-100 text-slate-700",
  },
};

const PRIORITY_STYLE: Record<string, string> = {
  Urgent: "border-red-200 bg-red-50 text-red-700",
  High: "border-amber-200 bg-amber-50 text-amber-700",
  Normal: "border-blue-100 bg-blue-50 text-blue-700",
  Low: "border-slate-200 bg-slate-50 text-slate-600",
};

const FILTERS: { key: StatusFilter; label: string }[] = [
  { key: "ALL", label: "All" },
  { key: "OPEN", label: "Open" },
  { key: "IN_PROGRESS", label: "In progress" },
  { key: "RESOLVED", label: "Resolved" },
];

function CopyIdButton({ value }: { value: string }) {
  const [copied, setCopied] = React.useState(false);
  async function handleCopy(event: React.MouseEvent) {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted browsers.
    }
  }
  return (
    <button
      type="button"
      onClick={(e) => void handleCopy(e)}
      aria-label={copied ? "Ticket ID copied" : "Copy ticket ID"}
      title={copied ? "Copied!" : "Copy ticket ID"}
      className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-primary/30 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
    >
      {copied ? <Check className="size-3.5 text-emerald-600" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
    </button>
  );
}

export default function SupportInbox() {
  const client = useQueryClient();
  const [cursor, setCursor] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState<StatusFilter>("ALL");
  const [search, setSearch] = React.useState("");
  const [id, setId] = React.useState<string>();
  const [status, setStatus] = React.useState("");

  const queryParams = new URLSearchParams();
  if (cursor) queryParams.set("cursor", cursor);
  if (filter !== "ALL") queryParams.set("status", filter);
  const qs = queryParams.toString();

  const list = useQuery({
    queryKey: [...SUPPORT_TICKETS_QUERY_KEY, filter, cursor],
    gcTime: 0,
    retry: false,
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
    queryFn: ({ signal }) => request<TicketListResponse>(path + (qs ? "?" + qs : ""), { signal }),
  });

  const detail = useQuery({
    queryKey: [...SUPPORT_TICKETS_QUERY_KEY, "ticket", id],
    enabled: !!id,
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) => request<Details>(path + "/" + id, { signal }),
  });

  const change = useMutation({
    mutationFn: () => request<Ticket>(path + "/" + id, { method: "PATCH", body: { status } }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: SUPPORT_TICKETS_QUERY_KEY });
      setStatus("");
      setId(undefined);
    },
  });

  const counts = list.data?.counts ?? { total: 0, open: 0, inProgress: 0, resolved: 0 };
  const rows = React.useMemo(() => {
    const items = list.data?.tickets ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((t) =>
      [t.subject, t.name, t.email, t.category, t.priority, t.id].some((field) => field?.toLowerCase().includes(q)),
    );
  }, [list.data?.tickets, search]);

  const ticket = detail.data;

  function selectFilter(next: StatusFilter) {
    setFilter(next);
    setCursor(null);
  }

  return (
    <div className="space-y-4">
      {/* Summary KPI cards */}
      <div className="grid grid-cols-2 gap-3 @3xl/workspace:grid-cols-4">
        {[
          { label: "Total tickets", value: counts.total, tone: "text-slate-900" },
          { label: "Open", value: counts.open, tone: "text-emerald-700" },
          { label: "In progress", value: counts.inProgress, tone: "text-sky-700" },
          { label: "Resolved", value: counts.resolved, tone: "text-slate-600" },
        ].map((stat) => (
          <Card key={stat.label} className="bg-white p-4">
            <p className="text-xs font-medium text-slate-500">{stat.label}</p>
            <p className={cn("mt-1 text-2xl font-bold tabular-nums", stat.tone)}>
              {list.isPending ? "—" : stat.value}
            </p>
          </Card>
        ))}
      </div>

      <SupportInsights/>
      <Card className="space-y-4 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Support tickets</h2>
            <p className="text-xs text-slate-500">
              Tickets submitted from the website and dashboard AI chatbot appear here automatically.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={list.isFetching}
            onClick={() => void list.refetch()}
            className="gap-1.5"
          >
            <RefreshCw className={cn("size-3.5", list.isFetching && "animate-spin")} aria-hidden />
            Refresh
          </Button>
        </div>

        {/* Filter tabs & search */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div role="tablist" aria-label="Filter tickets by status" className="flex flex-wrap gap-1.5">
            {FILTERS.map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectFilter(tab.key)}
                  className={cn(
                    "min-h-9 rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
                    active
                      ? "border-primary bg-primary text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search subject, email, ID…"
              aria-label="Search support tickets"
              className="pl-9"
            />
          </div>
        </div>

        {/* Ticket list */}
        {list.isPending ? (
          <div className="space-y-2.5">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-20 rounded-xl" />
            ))}
          </div>
        ) : list.isError ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            Could not load the support inbox. Click Refresh to try again.
          </div>
        ) : rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center">
            <p className="text-sm font-semibold text-slate-700">No support tickets found</p>
            <p className="mt-1 text-xs text-slate-500">
              {search
                ? "Try clearing your search filter."
                : filter === "ALL"
                  ? "When a user submits a ticket from the AI chatbot, it will show up here."
                  : "No tickets currently match this status."}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {rows.map((t) => {
              const meta = STATUS_META[t.status] ?? STATUS_META.OPEN;
              const priorityClass = PRIORITY_STYLE[t.priority] ?? PRIORITY_STYLE.Normal;
              const sourceLabel = t.organizationId ? "Organization" : "Website visitor";
              return (
                <div
                  key={t.id}
                  onClick={() => {
                    setId(t.id);
                    setStatus("");
                    change.reset();
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setId(t.id);
                      setStatus("");
                      change.reset();
                    }
                  }}
                  className="group flex cursor-pointer flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:border-primary/35 hover:bg-primary-soft/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900">{t.subject}</span>
                      <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold", meta.badge)}>
                        <span aria-hidden className={cn("size-1.5 rounded-full", meta.dot)} />
                        {meta.label}
                      </span>
                      <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium", priorityClass)}>
                        {t.priority}
                      </span>
                      {t.hasScreenshot && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500" title="Includes screenshot">
                          <ImageIcon className="size-3.5" aria-hidden />
                          Screenshot
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      {t.name && <span className="font-medium text-slate-700">{t.name}</span>}
                      {t.email && (
                        <span className="inline-flex items-center gap-1 truncate">
                          <Mail className="size-3 shrink-0 text-slate-400" aria-hidden />
                          {t.email}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        {t.organizationId ? <Building2 className="size-3 shrink-0" aria-hidden /> : <Globe className="size-3 shrink-0" aria-hidden />}
                        {sourceLabel}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span>{t.category}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span className="font-mono text-slate-600">{t.id}</span>
                      <CopyIdButton value={t.id} />
                      <span>· {new Date(t.createdAt).toLocaleString()}</span>
                    </div>
                  </div>

                  <span className="shrink-0 self-start rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 group-hover:border-primary/30 group-hover:text-primary">
                    View details
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {(cursor || list.data?.next) && (
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
            {cursor && (
              <Button variant="outline" size="sm" onClick={() => setCursor(null)}>
                Newest tickets
              </Button>
            )}
            {list.data?.next && (
              <Button variant="outline" size="sm" onClick={() => setCursor(list.data.next)}>
                Older tickets
              </Button>
            )}
          </div>
        )}
      </Card>

      {/* Ticket detail modal */}
      <Dialog
        open={!!id}
        onOpenChange={(open) => {
          if (!open && !change.isPending) {
            setId(undefined);
            setStatus("");
          }
        }}
      >
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="pr-6 text-base font-bold text-slate-900">
              {ticket?.subject ?? "Support request"}
            </DialogTitle>
            <DialogDescription className="flex flex-wrap items-center gap-2 pt-1 font-mono text-xs">
              <span>{id}</span>
              {id && <CopyIdButton value={id} />}
            </DialogDescription>
          </DialogHeader>

          {detail.isError ? (
            <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              Ticket details are unavailable.
            </p>
          ) : !ticket ? (
            <div className="space-y-3 py-2">
              <Skeleton className="h-16 rounded-xl" />
              <Skeleton className="h-24 rounded-xl" />
            </div>
          ) : (
            <div className="space-y-4 text-sm">
              <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs sm:grid-cols-2">
                <div>
                  <p className="text-slate-500">Submitted by</p>
                  <p className="mt-0.5 font-semibold text-slate-900">{ticket.name}</p>
                  <a className="text-primary underline underline-offset-2" href={"mailto:" + encodeURIComponent(ticket.email)}>
                    {ticket.email}
                  </a>
                </div>
                <div>
                  <p className="text-slate-500">Metadata</p>
                  <p className="mt-0.5 font-medium text-slate-800">
                    {ticket.category} · {ticket.priority} priority
                  </p>
                  <p className="text-slate-600">
                    {ticket.organizationId ? `Org: ${ticket.organizationId}` : "Website visitor"}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Created</p>
                  <p className="mt-0.5 text-slate-800">{new Date(ticket.createdAt).toLocaleString()}</p>
                </div>
                {ticket.updatedAt && (
                  <div>
                    <p className="text-slate-500">Last updated</p>
                    <p className="mt-0.5 text-slate-800">{new Date(ticket.updatedAt).toLocaleString()}</p>
                  </div>
                )}
              </div>

              <div>
                <p className="mb-1 text-xs font-semibold text-slate-500">Description</p>
                <p className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-white p-3 leading-relaxed text-slate-800">
                  {ticket.description}
                </p>
              </div>

              {ticket.screenshot && (
                <div>
                  <p className="mb-1 text-xs font-semibold text-slate-500">Attached screenshot</p>
                  <img
                    src={"data:image/png;base64," + ticket.screenshot}
                    alt="Submitted screenshot"
                    className="max-h-72 max-w-full rounded-xl border border-slate-200 object-contain"
                  />
                </div>
              )}

              <div className="space-y-2 border-t border-slate-100 pt-3">
                <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
                  Update status
                  <select
                    className="min-h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30"
                    value={status || ticket.status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    <option value="OPEN">Open</option>
                    <option value="IN_PROGRESS">In progress</option>
                    <option value="RESOLVED">Resolved</option>
                  </select>
                </label>
                {change.isError && (
                  <p role="alert" className="text-xs text-red-600">
                    Status update failed. Please try again.
                  </p>
                )}
                <Button
                  loading={change.isPending}
                  disabled={!status || status === ticket.status}
                  onClick={() => change.mutate()}
                  className="w-full sm:w-auto"
                >
                  Confirm status change
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
