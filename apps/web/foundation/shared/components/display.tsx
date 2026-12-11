"use client";

import * as React from "react";
import { Avatar, Badge, Button, Card, CardAction, CardDescription, CardHeader, CardTitle, IconTile, SimpleTooltip, cn, toast } from "@wavenexa/ui-components";
import { Check, Copy } from "lucide-react";
import type { UserSummary } from "../types";

type Tone = "success" | "warning" | "destructive" | "info" | "secondary" | "soft" | "outline";

/** Maps API status enums to badge tones; unknown values render neutral. */
const STATUS_TONES: Record<string, Tone> = {
  ACTIVE: "success",
  CONNECTED: "success",
  SUCCEEDED: "success",
  PAID: "success",
  ENABLED: "success",
  INVITED: "info",
  PENDING: "info",
  TRIALING: "info",
  OPEN: "info",
  RETRYING: "warning",
  PAUSED: "warning",
  PAST_DUE: "warning",
  EXPIRING: "warning",
  DRAFT: "secondary",
  ARCHIVED: "secondary",
  DISCONNECTED: "secondary",
  DEACTIVATED: "secondary",
  REVOKED: "secondary",
  EXPIRED: "secondary",
  CANCELED: "secondary",
  VOID: "secondary",
  FAILED: "destructive",
  ERROR: "destructive",
  DISABLED: "destructive",
  UNCOLLECTIBLE: "destructive",
};

export const humanize = (s: string) => s.toLowerCase().replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/** `<StatusBadge status="ACTIVE" />` → green "Active" pill with a dot. */
export function StatusBadge({ status, label, className }: { status: string; label?: string; className?: string }) {
  return (
    <Badge variant={STATUS_TONES[status] ?? "secondary"} dot size="sm" className={className}>
      {label ?? humanize(status)}
    </Badge>
  );
}

export function CopyButton({ value, label = "Copy", className, size = "icon-sm" }: { value: string; label?: string; className?: string; size?: "icon-sm" | "icon" | "sm" }) {
  const [copied, setCopied] = React.useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success("Copied to clipboard");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy. Select the text and copy it manually.");
    }
  };
  const icon = copied ? <Check className="text-success" /> : <Copy />;
  if (size === "sm")
    return (
      <Button type="button" variant="outline" size="sm" leftIcon={icon} onClick={copy} className={className}>
        {copied ? "Copied" : label}
      </Button>
    );
  return (
    <SimpleTooltip content={copied ? "Copied" : label}>
      <Button type="button" variant="ghost" size={size} onClick={copy} aria-label={label} className={className}>
        {icon}
      </Button>
    </SimpleTooltip>
  );
}

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000],
  ["month", 2_592_000],
  ["week", 604_800],
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
];

export function relativeTime(iso: string | Date): string {
  const secs = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  for (const [unit, s] of UNITS) if (Math.abs(secs) >= s) return rtf.format(Math.round(secs / s), unit);
  return "just now";
}

export const formatDateTime = (iso: string | Date) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
export const formatDate = (iso: string | Date) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(iso));

/** "3 hours ago" with the exact time on hover. */
export function TimeAgo({ value, className, fallback = "Never" }: { value: string | Date | null | undefined; className?: string; fallback?: string }) {
  if (!value) return <span className={cn("text-muted-foreground", className)}>{fallback}</span>;
  return (
    <time dateTime={new Date(value).toISOString()} title={formatDateTime(value)} className={className}>
      {relativeTime(value)}
    </time>
  );
}

export function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i ? 1 : 0)} ${units[i]}`;
}

export const formatNumber = (n: number) => new Intl.NumberFormat(undefined, { notation: n >= 100_000 ? "compact" : "standard" }).format(n);

/** Avatar + name + email cell. */
export function UserCell({ user, subtitle, className }: { user: UserSummary | null | undefined; subtitle?: React.ReactNode; className?: string }) {
  if (!user) return <span className="text-sm text-muted-foreground">—</span>;
  return (
    <div className={cn("flex min-w-0 items-center gap-2.5", className)}>
      <Avatar name={user.name} src={user.avatarUrl ?? undefined} size="sm" />
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold">{user.name}</div>
        <div className="truncate text-xs text-muted-foreground">{subtitle ?? user.email}</div>
      </div>
    </div>
  );
}

/** Card with a title row, used to group settings and detail sections. */
export function SectionCard({
  title,
  description,
  action,
  children,
  className,
  footer,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  footer?: React.ReactNode;
}) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      {children}
      {footer && <div className="-mx-6 -mb-6 mt-1 flex items-center justify-end gap-2 rounded-b-2xl border-t border-border bg-muted/30 px-6 py-3">{footer}</div>}
    </Card>
  );
}

/** Dashboard widget: label, big value, optional hint and progress. */
export function StatWidget({
  label,
  value,
  icon,
  hint,
  progress,
  tone = "primary",
  href,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  icon?: React.ReactNode;
  hint?: React.ReactNode;
  /** 0–100 */
  progress?: number;
  tone?: "primary" | "success" | "warning" | "danger" | "info" | "neutral";
  href?: string;
  className?: string;
}) {
  const bar = { primary: "bg-primary", success: "bg-success", warning: "bg-warning", danger: "bg-destructive", info: "bg-info", neutral: "bg-ink-400" }[tone];
  const body = (
    <Card padding="sm" interactive={!!href} className={cn("h-full gap-2", className)}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
        {icon && (
          <IconTile size="xs" tone={tone === "danger" ? "destructive" : tone}>
            {icon}
          </IconTile>
        )}
      </div>
      <div className="text-2xl font-extrabold tracking-tight tabular-nums">{value}</div>
      {progress !== undefined && (
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
          <div className={cn("h-full rounded-full transition-[width] duration-700", bar)} style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
        </div>
      )}
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </Card>
  );
  return href ? (
    <a href={href} className="block rounded-2xl focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30">
      {body}
    </a>
  ) : (
    body
  );
}

/** Definition list for detail panels. */
export function KeyValue({ items, className }: { items: { label: React.ReactNode; value: React.ReactNode }[]; className?: string }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[10rem_1fr]", className)}>
      {items.map((it, i) => (
        <React.Fragment key={i}>
          <dt className="text-muted-foreground">{it.label}</dt>
          <dd className="min-w-0 break-words font-medium">{it.value}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

/** Monospace secret / id with copy. */
export function CodeValue({ value, className, mask = false }: { value: string; className?: string; mask?: boolean }) {
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1 rounded-md bg-muted px-2 py-0.5 font-mono text-xs", className)}>
      <span className="truncate">{mask ? `${value.slice(0, 8)}${"•".repeat(12)}` : value}</span>
      <CopyButton value={value} className="size-6" />
    </span>
  );
}
