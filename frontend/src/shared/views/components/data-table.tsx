import { transient } from "@/services/api/recovery";
import { StaleNotice } from "./recovery";
import * as React from "react";
import {
  Button,
  Checkbox,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Pagination,
  PaginationButton,
  PaginationEllipsis,
  PaginationNext,
  PaginationPrevious,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeader,
  TableRow,
  TableSortButton,
  cn,
  pageRange,
} from "@wavenexa/ui";
import { Download, MoreHorizontal, RotateCcw, SearchX } from "lucide-react";
import type { ListState } from "@/shared/services/hooks/use-list-state";
import { DebouncedSearch } from "./debounced-search";
import { ErrorState } from "./states";

export interface DataTableColumn<T> {
  id: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  /** Server-side sort field; makes the header clickable. */
  sortField?: string;
  className?: string;
  headerClassName?: string;
  /** Hide below the md breakpoint. */
  hideOnMobile?: boolean;
}

export interface RowAction<T> {
  label: string;
  icon?: React.ReactNode;
  onSelect: (row: T) => void;
  destructive?: boolean;
  hidden?: (row: T) => boolean;
  /** Draw a separator before this item. */
  separator?: boolean;
}

export interface DataTableFilter {
  id: string;
  label: string;
  options: { value: string; label: string }[];
}

export interface BulkAction<T> {
  label: string;
  icon?: React.ReactNode;
  destructive?: boolean;
  onSelect: (rows: T[]) => void;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[] | undefined;
  total?: number;
  pageCount?: number;
  getRowId: (row: T) => string;
  /** From useListState(). Omit for a static, client-side table. */
  state?: ListState;
  onStateChange?: (patch: Partial<ListState>) => void;
  onSort?: (field: string) => void;
  loading?: boolean;
  /** Background refetch indicator (keeps rows visible). */
  fetching?: boolean;
  error?: unknown;
  onRetry?: () => void;
  searchPlaceholder?: string;
  /** False for lists the API cannot search: hides the search box (pagination stays). Default true. */
  searchable?: boolean;
  filters?: DataTableFilter[];
  /** Extra toolbar content (right side), e.g. buttons. */
  toolbar?: React.ReactNode;
  onExport?: () => void;
  rowActions?: RowAction<T>[];
  onRowClick?: (row: T) => void;
  bulkActions?: BulkAction<T>[];
  /** Shown when there is no data at all (no search / filters active). */
  emptyState?: React.ReactNode;
  pageSizes?: number[];
  density?: "compact" | "default" | "comfortable";
  /** Accessible name for the table. */
  label: string;
  className?: string;
}

/**
 * The Foundation data table: server-side search, filters, sort and pagination; row selection with
 * bulk actions; row action menus; loading skeletons, empty, no-results and error states.
 * Every list screen in every module uses this.
 */
export function DataTable<T>({
  columns,
  rows,
  total = rows?.length ?? 0,
  pageCount = 1,
  getRowId,
  state,
  onStateChange,
  onSort,
  loading,
  fetching,
  error,
  onRetry,
  searchPlaceholder = "Search…",
  searchable = true,
  filters,
  toolbar,
  onExport,
  rowActions,
  onRowClick,
  bulkActions,
  emptyState,
  pageSizes = [10, 25, 50, 100],
  density = "default",
  label,
  className,
}: DataTableProps<T>) {
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const selectable = !!bulkActions?.length;
  const hasActions = !!rowActions?.length;
  const colCount = columns.length + (selectable ? 1 : 0) + (hasActions ? 1 : 0);
  const filtered = !!state && (!!state.search || (filters ?? []).some((f) => state[f.id]));

  // Drop selections that are no longer on screen (page / filter change).
  React.useEffect(() => {
    if (!rows) return;
    const visible = new Set(rows.map(getRowId));
    setSelected((s) => {
      const next = new Set([...s].filter((id) => visible.has(id)));
      return next.size === s.size ? s : next;
    });
  }, [rows, getRowId]);

  const selectedRows = (rows ?? []).filter((r) => selected.has(getRowId(r)));
  const allSelected = !!rows?.length && selectedRows.length === rows.length;
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set((rows ?? []).map(getRowId)));
  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (error && (!rows || !transient(error))) return <ErrorState error={error} onRetry={onRetry} className={className} />;
  const showToolbar = (!!state && (searchable || !!filters?.length)) || !!toolbar || !!onExport;

  return (
    <div className={cn("grid min-w-0 grid-cols-1 gap-3", className)}>
      {showToolbar && (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          {state && onStateChange && searchable && (
            <DebouncedSearch
              value={state.search}
              onSearch={(search) => onStateChange({ search })}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              wrapperClassName="sm:max-w-xs"
              size="sm"
            />
          )}
          {state &&
            onStateChange &&
            filters?.map((f) => (
              <Select key={f.id} value={(state[f.id] as string | undefined) ?? "__all"} onValueChange={(v) => onStateChange({ [f.id]: v === "__all" ? undefined : v })}>
                <SelectTrigger size="sm" className="sm:w-44" aria-label={f.label}>
                  <SelectValue placeholder={f.label} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all">All {f.label.toLowerCase()}</SelectItem>
                  {f.options.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ))}
          {filtered && onStateChange && (
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<RotateCcw />}
              onClick={() => onStateChange({ search: "", ...Object.fromEntries((filters ?? []).map((f) => [f.id, undefined])) })}
            >
              Reset
            </Button>
          )}
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            {fetching && !loading && <span className="text-xs text-muted-foreground" aria-live="polite">Updating…</span>}
            {onExport && (
              <Button variant="outline" size="sm" leftIcon={<Download />} onClick={onExport}>
                Export
              </Button>
            )}
            {toolbar}
          </div>
        </div>
      )}

      {!error && selectable && selectedRows.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary-soft/50 px-3 py-2 text-sm animate-in fade-in-0 slide-in-from-top-1" role="region" aria-label="Bulk actions">
          <span className="font-semibold">{selectedRows.length} selected</span>
          <span className="mx-1 h-4 w-px bg-border" aria-hidden />
          {bulkActions!.map((a) => (
            <Button key={a.label} size="xs" variant={a.destructive ? "destructive" : "outline"} leftIcon={a.icon} onClick={() => a.onSelect(selectedRows)}>
              {a.label}
            </Button>
          ))}
          <Button size="xs" variant="ghost" className="ml-auto" onClick={() => setSelected(new Set())}>
            Clear
          </Button>
        </div>
      )}

      {!!error && onRetry && <StaleNotice retry={onRetry} busy={fetching} />}
        <Table aria-label={label} density={density} aria-busy={loading || undefined}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {selectable && (
                <TableHead>
                  <Checkbox checked={allSelected ? true : selectedRows.length ? "indeterminate" : false} onCheckedChange={toggleAll} aria-label="Select all rows" />
                </TableHead>
              )}
              {columns.map((c) => (
                <TableHead key={c.id} className={c.headerClassName} aria-sort={c.sortField && state?.sort === c.sortField ? (state.order === "asc" ? "ascending" : "descending") : undefined}>
                  {c.sortField && onSort ? (
                    <TableSortButton direction={state?.sort === c.sortField ? (state.order ?? "asc") : false} onClick={() => onSort(c.sortField!)}>
                      {c.header}
                    </TableSortButton>
                  ) : (
                    c.header
                  )}
                </TableHead>
              ))}
              {hasActions && <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && !rows ? (
              Array.from({ length: Math.min(state?.pageSize ?? 6, 8) }, (_, i) => (
                <TableRow key={i} className="hover:bg-transparent">
                  {Array.from({ length: colCount }, (_, j) => (
                    <TableCell key={j}>
                      <Skeleton className={cn("h-4", j === 0 ? "w-40" : "w-20")} />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : !rows || rows.length === 0 ? (
              <TableEmpty colSpan={colCount} className="h-auto py-2">
                {filtered || !emptyState ? (
                  <div className="flex flex-col items-center gap-2 py-12">
                    <SearchX className="size-6 text-muted-foreground" aria-hidden />
                    <p className="font-semibold text-foreground">No results</p>
                    <p>Try a different search or clear the filters.</p>
                  </div>
                ) : (
                  <div className="py-6 text-left">{emptyState}</div>
                )}
              </TableEmpty>
            ) : (
              rows.map((row) => {
                const id = getRowId(row);
                const visibleActions = (rowActions ?? []).filter((a) => !a.hidden?.(row));
                return (
                  <TableRow
                    key={id}
                    data-state={selected.has(id) ? "selected" : undefined}
                    className={cn(onRowClick && "cursor-pointer", fetching && "opacity-70 transition-opacity")}
                    onClick={onRowClick ? (e) => !(e.target as HTMLElement).closest("button,a,[role=checkbox],[role=menuitem]") && onRowClick(row) : undefined}
                  >
                    {selectable && (
                      <TableCell>
                        <Checkbox checked={selected.has(id)} onCheckedChange={() => toggle(id)} aria-label="Select row" />
                      </TableCell>
                    )}
                    {columns.map((c) => (
                      <TableCell key={c.id} className={c.className}>
                        {c.cell(row)}
                      </TableCell>
                    ))}
                    {hasActions && (
                      <TableCell className="text-right">
                        {visibleActions.length > 0 && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon-sm" aria-label="Row actions">
                                <MoreHorizontal />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-48">
                              {visibleActions.map((a) => (
                                <React.Fragment key={a.label}>
                                  {a.separator && <DropdownMenuSeparator />}
                                  <DropdownMenuItem variant={a.destructive ? "destructive" : undefined} onSelect={() => a.onSelect(row)}>
                                    {a.icon}
                                    {a.label}
                                  </DropdownMenuItem>
                                </React.Fragment>
                              ))}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>

      {state && onStateChange && total > 0 && (
        <div className="flex flex-col items-center justify-between gap-3 text-sm text-muted-foreground sm:flex-row sm:flex-wrap">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <span>
              {(state.page - 1) * state.pageSize + 1}–{Math.min(state.page * state.pageSize, total)} of {total.toLocaleString()}
            </span>
            <Select value={String(state.pageSize)} onValueChange={(v) => onStateChange({ pageSize: Number(v), page: 1 })}>
              <SelectTrigger size="sm" className="w-28" aria-label="Rows per page">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pageSizes.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n} / page
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {pageCount > 1 && (
            <Pagination>
              <PaginationPrevious disabled={state.page <= 1} onClick={() => onStateChange({ page: state.page - 1 })} />
              {pageRange(state.page, pageCount).map((p, i) =>
                p === "…" ? (
                  <PaginationEllipsis key={`e${i}`} />
                ) : (
                  <PaginationButton key={p} active={p === state.page} onClick={() => onStateChange({ page: p })}>
                    {p}
                  </PaginationButton>
                ),
              )}
              <PaginationNext disabled={state.page >= pageCount} onClick={() => onStateChange({ page: state.page + 1 })} />
            </Pagination>
          )}
        </div>
      )}
    </div>
  );
}
