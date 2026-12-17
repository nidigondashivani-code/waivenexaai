import * as React from "react";
import { Link } from "@/shared/controllers/router";
import {
  Badge,
  Button,
  Card,
  Pagination,
  PaginationButton,
  PaginationEllipsis,
  PaginationNext,
  PaginationPrevious,
  SearchInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SimpleTooltip,
  Skeleton,
  Switch,
  cn,
  pageRange,
} from "@wavenexa/ui";
import { BellOff, CheckCheck, Mail, MailOpen, RotateCcw, Trash2 } from "lucide-react";
import { SEVERITY_ICON } from "@/views/layouts/dashboard/header/notification-center";
import { EmptyCard, ErrorState, TimeAgo, useDebouncedValue } from "@/shared";
import { useNotificationMutations, useNotifications } from "@/modules/notifications/services/api";
import { NOTIFICATION_CATEGORIES, NOTIFICATION_SEVERITIES, SEVERITY_LABELS, categoryLabel, type NotificationItem, type NotificationSeverity } from "@/modules/notifications/models/types";

const PAGE_SIZE = 20;
const ALL = "__all";

/** Full inbox: filters, paginated list, per-item read/unread/delete and "mark all read". */
export function NotificationInbox() {
  const [search, setSearch] = React.useState("");
  const [category, setCategory] = React.useState<string | undefined>();
  const [severity, setSeverity] = React.useState<NotificationSeverity | undefined>();
  const [unread, setUnread] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const debounced = useDebouncedValue(search.trim(), 300);

  React.useEffect(() => setPage(1), [debounced, category, severity, unread]);

  const { data, isLoading, isFetching, error, refetch } = useNotifications({
    page,
    pageSize: PAGE_SIZE,
    search: debounced || undefined,
    category,
    severity,
    unread,
  });
  const { markRead, markUnread, markAllRead, remove } = useNotificationMutations();
  const filtered = !!debounced || !!category || !!severity || unread;
  const pageCount = data?.pageCount ?? 1;

  // Deleting the last item on a page moves back one page.
  React.useEffect(() => {
    if (data && page > 1 && data.items.length === 0 && page > data.pageCount) setPage(Math.max(1, data.pageCount));
  }, [data, page]);

  const reset = () => {
    setSearch("");
    setCategory(undefined);
    setSeverity(undefined);
    setUnread(false);
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <SearchInput
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search notifications"
          aria-label="Search notifications"
          wrapperClassName="sm:max-w-xs"
          size="sm"
        />
        <Select value={category ?? ALL} onValueChange={(v) => setCategory(v === ALL ? undefined : v)}>
          <SelectTrigger size="sm" className="sm:w-40" aria-label="Category">
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All categories</SelectItem>
            {NOTIFICATION_CATEGORIES.map((c) => (
              <SelectItem key={c.value} value={c.value}>
                {c.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={severity ?? ALL} onValueChange={(v) => setSeverity(v === ALL ? undefined : (v as NotificationSeverity))}>
          <SelectTrigger size="sm" className="sm:w-36" aria-label="Severity">
            <SelectValue placeholder="Severity" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All severities</SelectItem>
            {NOTIFICATION_SEVERITIES.map((s) => (
              <SelectItem key={s} value={s}>
                {SEVERITY_LABELS[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <label className="flex h-8 cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-3 text-xs font-semibold">
          <Switch size="sm" checked={unread} onCheckedChange={setUnread} aria-label="Unread only" />
          Unread only
        </label>
        {filtered && (
          <Button variant="ghost" size="sm" leftIcon={<RotateCcw />} onClick={reset}>
            Reset
          </Button>
        )}
        <div className="flex items-center gap-2 sm:ml-auto">
          {isFetching && !isLoading && (
            <span className="text-xs text-muted-foreground" aria-live="polite">
              Updating…
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            leftIcon={<CheckCheck />}
            loading={markAllRead.isPending}
            disabled={!data?.items.length}
            onClick={() => markAllRead.mutate(category ? { category } : {})}
          >
            {category ? `Mark ${categoryLabel(category).toLowerCase()} read` : "Mark all read"}
          </Button>
        </div>
      </div>

      {isLoading ? (
        <Card padding="none" aria-busy="true" aria-label="Loading notifications">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex gap-3 border-b border-border px-5 py-4 last:border-0">
              <Skeleton className="size-9 rounded-xl" />
              <div className="grid flex-1 gap-1.5">
                <Skeleton className="h-4 w-64 max-w-full" />
                <Skeleton className="h-3 w-full max-w-md" />
              </div>
            </div>
          ))}
        </Card>
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : !data?.items.length ? (
        <EmptyCard
          icon={<BellOff />}
          title={filtered ? "No notifications match" : "You're all caught up"}
          description={filtered ? "Try a different search or clear the filters." : "Security alerts, team changes, billing and integration updates appear here."}
          action={
            filtered ? (
              <Button variant="outline" size="sm" onClick={reset}>
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <ul aria-label="Notifications">
            {data.items.map((n) => (
              <NotificationRow
                key={n.id}
                n={n}
                onRead={() => markRead.mutate(n)}
                onToggleRead={() => (n.readAt ? markUnread.mutate(n) : markRead.mutate(n))}
                onDelete={() => remove.mutate(n)}
                busy={(markRead.isPending && markRead.variables?.id === n.id) || (markUnread.isPending && markUnread.variables?.id === n.id) || (remove.isPending && remove.variables?.id === n.id)}
              />
            ))}
          </ul>
        </Card>
      )}

      {data && data.total > 0 && (
        <div className="flex flex-col items-center justify-between gap-3 text-sm text-muted-foreground sm:flex-row">
          <span>
            {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, data.total)} of {data.total}
          </span>
          {pageCount > 1 && (
            <Pagination aria-label="Notification pages">
              <PaginationPrevious disabled={page <= 1} onClick={() => setPage(page - 1)} />
              {pageRange(page, pageCount).map((p, i) =>
                p === "…" ? (
                  <PaginationEllipsis key={`e${i}`} />
                ) : (
                  <PaginationButton key={p} active={p === page} aria-current={p === page ? "page" : undefined} onClick={() => setPage(p)}>
                    {p}
                  </PaginationButton>
                ),
              )}
              <PaginationNext disabled={page >= pageCount} onClick={() => setPage(page + 1)} />
            </Pagination>
          )}
        </div>
      )}
    </div>
  );
}

function NotificationRow({
  n,
  onRead,
  onToggleRead,
  onDelete,
  busy,
}: {
  n: NotificationItem;
  onRead: () => void;
  onToggleRead: () => void;
  onDelete: () => void;
  busy: boolean;
}) {
  const sev = SEVERITY_ICON[n.severity] ?? SEVERITY_ICON.INFO;
  const content = (
    <>
      <span className={cn("mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl", sev.className)}>
        <sev.icon className="size-4" aria-hidden />
        <span className="sr-only">{SEVERITY_LABELS[n.severity]}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className={cn("text-sm", n.readAt ? "text-foreground/80" : "font-semibold")}>{n.title}</span>
          {!n.readAt && (
            <span className="size-2 shrink-0 rounded-full bg-primary" aria-hidden>
              <span className="sr-only">Unread</span>
            </span>
          )}
        </span>
        {n.body && <span className="mt-0.5 line-clamp-2 block text-sm text-muted-foreground">{n.body}</span>}
        <span className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="secondary" size="sm">
            {categoryLabel(n.category)}
          </Badge>
          <TimeAgo value={n.createdAt} />
        </span>
      </span>
    </>
  );
  const main = "flex min-w-0 flex-1 gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30";

  return (
    <li className={cn("group flex items-start gap-2 border-b border-border px-4 py-3.5 transition-colors last:border-0 hover:bg-muted/40 sm:px-5", !n.readAt && "bg-primary-soft/20")}>
      {n.link ? (
        <Link href={n.link} className={main} onClick={() => !n.readAt && onRead()}>
          {content}
        </Link>
      ) : (
        <div className={main}>{content}</div>
      )}
      <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
        <SimpleTooltip content={n.readAt ? "Mark as unread" : "Mark as read"}>
          <Button variant="ghost" size="icon-sm" disabled={busy} onClick={onToggleRead} aria-label={n.readAt ? `Mark "${n.title}" as unread` : `Mark "${n.title}" as read`}>
            {n.readAt ? <Mail /> : <MailOpen />}
          </Button>
        </SimpleTooltip>
        <SimpleTooltip content="Delete">
          <Button variant="ghost" size="icon-sm" disabled={busy} onClick={onDelete} aria-label={`Delete "${n.title}"`} className="text-muted-foreground hover:text-destructive">
            <Trash2 />
          </Button>
        </SimpleTooltip>
      </div>
    </li>
  );
}
