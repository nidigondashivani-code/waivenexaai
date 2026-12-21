import * as React from "react";
import { ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react";
import { cn } from "../lib/utils";
import { buttonVariants } from "./button";

export function Pagination({ className, ...props }: React.HTMLAttributes<HTMLElement>) {
  return <nav role="navigation" aria-label="pagination" className={cn("flex flex-wrap items-center justify-center gap-1", className)} {...props} />;
}

export function PaginationButton({ active, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      className={cn(
        buttonVariants({ variant: active ? "outline" : "ghost", size: "icon-sm" }),
        "font-mono text-xs active:scale-100",
        active && "border-primary/40 text-primary",
        className,
      )}
      {...props}
    />
  );
}

export function PaginationPrevious(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <PaginationButton aria-label="Previous page" {...props}>
      <ChevronLeft />
    </PaginationButton>
  );
}

export function PaginationNext(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <PaginationButton aria-label="Next page" {...props}>
      <ChevronRight />
    </PaginationButton>
  );
}

export function PaginationEllipsis({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("grid size-8 place-items-center text-muted-foreground", className)}>
      <MoreHorizontal className="size-4" />
    </span>
  );
}

/** Page numbers to show, with "…" gaps. pageRange(5, 20) → [1, "…", 4, 5, 6, "…", 20] */
export function pageRange(current: number, total: number, siblings = 1): (number | "…")[] {
  if (total <= 0) return [];
  const pages: (number | "…")[] = [1];
  const start = Math.max(2, current - siblings);
  const end = Math.min(total - 1, current + siblings);
  if (start > 2) pages.push("…");
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push("…");
  if (total > 1) pages.push(total);
  return pages;
}
