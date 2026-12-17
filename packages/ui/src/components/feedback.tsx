import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import { cn } from "../lib/utils";

export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden
      className={cn(
        "rounded-md bg-muted bg-[linear-gradient(90deg,transparent_0%,color-mix(in_oklab,var(--surface)_70%,transparent)_50%,transparent_100%)] bg-size-[200%_100%] animate-shimmer",
        className,
      )}
      {...props}
    />
  );
}

export function Separator({
  orientation = "horizontal",
  className,
  label,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { orientation?: "horizontal" | "vertical"; label?: React.ReactNode }) {
  if (label) {
    return (
      <div role="separator" className={cn("flex items-center gap-3 font-mono text-2xs uppercase tracking-widest text-ink-400", className)} {...props}>
        <span className="h-px flex-1 bg-border" />
        {label}
        <span className="h-px flex-1 bg-border" />
      </div>
    );
  }
  return (
    <div
      role="separator"
      aria-orientation={orientation}
      className={cn("shrink-0 bg-border", orientation === "horizontal" ? "h-px w-full" : "h-full w-px", className)}
      {...props}
    />
  );
}

export function Progress({
  value = 0,
  className,
  indicatorClassName,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { value?: number; indicatorClassName?: string }) {
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
      className={cn("relative h-2 w-full overflow-hidden rounded-full bg-muted", className)}
      {...props}
    >
      <div
        className={cn("h-full rounded-full bg-primary transition-[width] duration-500 ease-(--ease-standard)", indicatorClassName)}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

const alertVariants = cva("relative flex gap-3 rounded-xl border p-4 text-sm [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0", {
  variants: {
    variant: {
      info: "border-info/25 bg-info/8 [&>svg]:text-info",
      success: "border-success/25 bg-success/8 [&>svg]:text-success",
      warning: "border-warning/30 bg-warning/10 [&>svg]:text-warning-600 dark:[&>svg]:text-warning",
      destructive: "border-destructive/25 bg-destructive/8 [&>svg]:text-destructive",
      neutral: "border-border bg-muted/50 [&>svg]:text-muted-foreground",
    },
  },
  defaultVariants: { variant: "info" },
});

const alertIcons = { info: Info, success: CheckCircle2, warning: AlertTriangle, destructive: XCircle, neutral: Info } as const;

export interface AlertProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title">, VariantProps<typeof alertVariants> {
  title?: React.ReactNode;
  icon?: React.ReactNode | false;
  action?: React.ReactNode;
}

/** Inline banner for contextual messages. */
export function Alert({ variant, title, icon, action, className, children, ...props }: AlertProps) {
  const Icon = alertIcons[variant ?? "info"];
  return (
    <div role="alert" className={cn(alertVariants({ variant }), className)} {...props}>
      {icon === false ? null : (icon ?? <Icon />)}
      <div className="flex-1 space-y-1">
        {title && <p className="font-semibold leading-tight text-foreground">{title}</p>}
        {children && <div className="text-muted-foreground">{children}</div>}
      </div>
      {action && <div className="shrink-0 self-center">{action}</div>}
    </div>
  );
}

/** Centered placeholder for empty lists, no search results and first-run states. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border p-10 text-center", className)}>
      {icon && <div className="grid size-12 place-items-center rounded-xl bg-primary-soft text-primary-soft-foreground [&_svg]:size-5">{icon}</div>}
      <div className="space-y-1">
        <p className="font-bold">{title}</p>
        {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      </div>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
