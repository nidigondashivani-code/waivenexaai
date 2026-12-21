import * as React from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { cn } from "../lib/utils";

export interface TableProps extends React.TableHTMLAttributes<HTMLTableElement> {
  /** Wrapper classes (border / radius / scroll container). */
  containerClassName?: string;
  /** Keep the header visible while the container scrolls. */
  stickyHeader?: boolean;
  density?: "compact" | "default" | "comfortable";
}

export function Table({ className, containerClassName, stickyHeader, density = "default", ...props }: TableProps) {
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={props["aria-label"] ?? "Scrollable table"}
      data-density={density}
      data-sticky={stickyHeader || undefined}
      className={cn("group/table relative min-w-0 w-full max-w-full overflow-auto overscroll-x-contain rounded-xl border border-border bg-card scrollbar-thin", containerClassName)}
    >
      <table className={cn("w-full [overflow-wrap:normal] caption-bottom border-collapse text-sm", className)} {...props} />
    </div>
  );
}

export function TableHeader({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead
      className={cn(
        "bg-muted/60 group-data-[sticky]/table:sticky group-data-[sticky]/table:top-0 group-data-[sticky]/table:z-10 group-data-[sticky]/table:backdrop-blur",
        className,
      )}
      {...props}
    />
  );
}
export function TableBody({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={cn("[&_tr:last-child]:border-0", className)} {...props} />;
}
export function TableFooter({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <tfoot className={cn("border-t bg-muted/40 font-semibold [&>tr]:last:border-b-0", className)} {...props} />;
}
export function TableRow({ className, ...props }: React.HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={cn("border-b border-border transition-colors hover:bg-muted/40 data-[state=selected]:bg-primary-soft/50", className)}
      {...props}
    />
  );
}

const cellPadding = "px-4 group-data-[density=compact]/table:px-3 group-data-[density=comfortable]/table:px-5";

export function TableHead({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      className={cn(
        "h-10 whitespace-nowrap border-b border-border text-left align-middle font-mono text-2xs font-medium uppercase tracking-wider text-muted-foreground",
        "[&:has([role=checkbox])]:w-10 [&:has([role=checkbox])]:pr-0",
        cellPadding,
        className,
      )}
      {...props}
    />
  );
}
export function TableCell({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td
      className={cn(
        "py-3 align-middle group-data-[density=compact]/table:py-2 group-data-[density=comfortable]/table:py-4 [&:has([role=checkbox])]:pr-0",
        cellPadding,
        className,
      )}
      {...props}
    />
  );
}
export function TableCaption({ className, ...props }: React.HTMLAttributes<HTMLTableCaptionElement>) {
  return <caption className={cn("py-3 text-sm text-muted-foreground", className)} {...props} />;
}

export type SortDirection = "asc" | "desc" | false;

/** Header button that displays a sort direction. Sorting itself is up to the caller. */
export function TableSortButton({
  direction = false,
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { direction?: SortDirection }) {
  const Icon = direction === "asc" ? ArrowUp : direction === "desc" ? ArrowDown : ChevronsUpDown;
  return (
    <button
      type="button"
      className={cn(
        "-ml-1.5 inline-flex items-center gap-1 rounded-sm px-1.5 py-1 uppercase transition-colors hover:bg-muted hover:text-foreground",
        direction && "text-foreground",
        className,
      )}
      {...props}
    >
      {children}
      <Icon className={cn("size-3", !direction && "opacity-50")} />
    </button>
  );
}

/** Full-width row for empty / loading states. */
export function TableEmpty({ colSpan, children, className }: { colSpan: number; children: React.ReactNode; className?: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className={cn("h-40 text-center text-sm text-muted-foreground", className)}>
        {children}
      </td>
    </tr>
  );
}
