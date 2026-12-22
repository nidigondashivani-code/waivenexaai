import * as React from "react";
import { cn } from "../lib/utils";

export interface AppHeaderProps extends React.HTMLAttributes<HTMLElement> {
  /** Left slot: sidebar trigger, breadcrumb, title. */
  start?: React.ReactNode;
  /** Center slot: search, command palette trigger. Hidden below `md`. */
  center?: React.ReactNode;
  /** Right slot: actions, notifications, user menu. */
  end?: React.ReactNode;
  /** Frosted background with a border once content scrolls under it. Default true. */
  sticky?: boolean;
}

/** Top application bar with three layout slots. Height follows `--header-height`. */
export function AppHeader({ start, center, end, sticky = true, className, children, ...props }: AppHeaderProps) {
  return (
    <header
      className={cn(
        "@container/bar z-20 flex h-(--header-height) shrink-0 items-center gap-1 border-b border-border px-2 min-[375px]:gap-2 lg:px-5",
        sticky ? "glass sticky top-0" : "bg-surface",
        className,
      )}
      {...props}
    >
      {children ?? (
        <>
          <div className="flex min-w-0 flex-1 items-center gap-2">{start}</div>
          {center && <div className="hidden w-full max-w-md md:block">{center}</div>}
          <div className="flex shrink-0 items-center justify-end gap-1 @2xl/bar:gap-1.5">{end}</div>
        </>
      )}
    </header>
  );
}

export interface PageHeaderProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Usually a <BreadcrumbTrail>. */
  breadcrumb?: React.ReactNode;
  /** Primary page actions (buttons). */
  actions?: React.ReactNode;
  /** Small label above the title. */
  eyebrow?: React.ReactNode;
}

/** Page title block: breadcrumb, eyebrow, title, description and actions. Stacks on mobile. */
export function PageHeader({ title, description, breadcrumb, actions, eyebrow, className, children, ...props }: PageHeaderProps) {
  return (
    <div className={cn("flex flex-col gap-4 pb-6", className)} {...props}>
      {breadcrumb}
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          {eyebrow}
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
          {description && <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 [&>div]:flex-wrap">{actions}</div>}
      </div>
      {children}
    </div>
  );
}
