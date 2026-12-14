"use client";

import { Pagination, PaginationButton, PaginationEllipsis, PaginationNext, PaginationPrevious, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, pageRange } from "@wavenexa/ui-components";

/** Page controls shared by the timeline and table views. */
export function LogPagination({
  page,
  pageSize,
  total,
  pageCount,
  onChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
  onChange: (patch: { page?: number; pageSize?: number }) => void;
}) {
  if (total === 0) return null;
  return (
    <div className="flex flex-col items-center justify-between gap-3 text-sm text-muted-foreground sm:flex-row">
      <div className="flex items-center gap-3">
        <span>
          {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total.toLocaleString()}
        </span>
        <Select value={String(pageSize)} onValueChange={(v) => onChange({ pageSize: Number(v), page: 1 })}>
          <SelectTrigger size="sm" className="w-28" aria-label="Rows per page">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[25, 50, 100].map((n) => (
              <SelectItem key={n} value={String(n)}>
                {n} / page
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {pageCount > 1 && (
        <Pagination>
          <PaginationPrevious disabled={page <= 1} onClick={() => onChange({ page: page - 1 })} />
          {pageRange(page, pageCount).map((p, i) =>
            p === "…" ? (
              <PaginationEllipsis key={`e${i}`} />
            ) : (
              <PaginationButton key={p} active={p === page} onClick={() => onChange({ page: p })}>
                {p}
              </PaginationButton>
            ),
          )}
          <PaginationNext disabled={page >= pageCount} onClick={() => onChange({ page: page + 1 })} />
        </Pagination>
      )}
    </div>
  );
}
