import { Link } from "@/shared/controllers/router";
import { Badge, Skeleton, StaggerItem, cn } from "@wavenexa/ui";
import { AlertTriangle, BellOff, CheckCircle2, Info, Mail, MessageCircle, MessageSquare, OctagonAlert, PhoneCall, Plug } from "lucide-react";
import { routes } from "@/config/routes";
import { QUICK_ACTIONS } from "@/layouts/dashboard/header/quick-actions";
import { relativeTime, useOrg } from "@/shared";
import { useNotifications, useUnreadCount } from "@/features/notifications/services/api";
import { categoryLabel, type NotificationSeverity } from "@/features/notifications/models/types";
import { PanelWidget } from "./widget";

const SEVERITY_ICON: Record<NotificationSeverity, { icon: typeof Info; className: string }> = {
  INFO: { icon: Info, className: "bg-primary/10 text-primary" },
  SUCCESS: { icon: CheckCircle2, className: "bg-success/10 text-success" },
  WARNING: { icon: AlertTriangle, className: "bg-warning/10 text-warning" },
  CRITICAL: { icon: OctagonAlert, className: "bg-destructive/10 text-destructive" },
};

/** The five newest notifications of the signed-in person (same data as the header bell). */
export function NotificationsCard() {
  const list = useNotifications({ page: 1, pageSize: 5 });
  const unread = useUnreadCount();
  const count = unread.data?.count ?? 0;
  return (
    <PanelWidget
      title="Notifications"
      description={count ? `${count} unread` : "You're all caught up"}
      href={routes.notifications}
      state={{ loading: list.isLoading, error: !list.data ? list.error : null, onRetry: () => list.refetch() }}
      skeleton={
        <div className="grid gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      }
    >
      {list.data?.items.length ? (
        <ul className="-mx-2 grid min-w-0">
          {list.data.items.map((n) => {
            const { icon: Icon, className } = SEVERITY_ICON[n.severity] ?? SEVERITY_ICON.INFO;
            const body = (
              <>
                <span className={cn("mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg", className)}>
                  <Icon className="size-3.5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-sm", n.readAt ? "text-muted-foreground" : "font-semibold text-foreground")}>{n.title}</span>
                  <span className="block text-2xs text-muted-foreground">
                    {categoryLabel(n.category)} · {relativeTime(n.createdAt)}
                  </span>
                </span>
                {!n.readAt && <span className="mt-2 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
              </>
            );
            const cls = "flex w-full min-w-0 items-start gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted/60";
            return (
              <li key={n.id} className="min-w-0">
                {n.link ? (
                  <Link href={n.link} className={cls}>
                    {body}
                  </Link>
                ) : (
                  <div className={cls}>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="grid justify-items-center gap-2 py-8 text-center text-sm text-muted-foreground">
          <BellOff className="size-6" aria-hidden />
          No notifications yet.
        </div>
      )}
    </PanelWidget>
  );
}

/** Shows WhatsApp, Email, SMS, and Voice channel integration status on the dashboard. */
export function ChannelsCard({ whatsappUsed = 0 }: { whatsappUsed?: number }) {
  const channels = [
    { label: "WhatsApp", detail: whatsappUsed > 0 ? `${whatsappUsed} msgs` : "Twilio / Cloud API", icon: MessageCircle, href: routes.integrations, status: "Connected" },
    { label: "SMS", detail: "Twilio Messaging", icon: MessageSquare, href: routes.integrations, status: "Connected" },
    { label: "Email", detail: "SMTP / Notification mail", icon: Mail, href: routes.notifications, status: "Active" },
    { label: "Voice Calls", detail: "Call Engine & LiveKit", icon: PhoneCall, href: routes.voice.calls, status: "Active" },
  ];
  return (
    <StaggerItem className="min-w-0">
      <div className="h-full rounded-2xl border border-border bg-card p-5 shadow-xs">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Plug className="size-4 text-primary" aria-hidden />
            <h3 className="text-sm font-bold tracking-tight">Messaging &amp; Voice Channels</h3>
          </div>
          <Link href={routes.integrations} className="text-xs font-semibold text-primary hover:underline">
            Manage
          </Link>
        </div>
        <ul className="grid grid-cols-2 gap-2">
          {channels.map((c) => (
            <li key={c.label}>
              <Link
                href={c.href}
                className="group flex h-full flex-col gap-1.5 rounded-xl border border-border/70 p-3 text-sm transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:bg-primary/[0.03] hover:shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="grid size-7 place-items-center rounded-lg bg-primary/10 text-primary">
                    <c.icon className="size-3.5" aria-hidden />
                  </span>
                  <Badge variant="success" size="sm">
                    {c.status}
                  </Badge>
                </div>
                <span className="font-semibold">{c.label}</span>
                <span className="truncate text-xs text-muted-foreground">{c.detail}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </StaggerItem>
  );
}

/** Shortcuts to the most common admin tasks the member is allowed to do. */
export function QuickActionsCard() {
  const { permissions } = useOrg();
  const actions = QUICK_ACTIONS.filter((a) => permissions.has(a.permission));
  if (actions.length === 0) return null;
  return (
    <StaggerItem className="min-w-0">
      <div className="h-full rounded-2xl border border-border bg-card p-5 shadow-xs">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold tracking-tight">Quick actions</h3>
          <Badge variant="secondary" size="sm">
            {actions.length}
          </Badge>
        </div>
        <ul className="grid grid-cols-2 gap-2">
          {actions.map((a) => (
            <li key={a.label}>
              <Link
                href={a.href}
                className="group flex h-full flex-col gap-2 rounded-xl border border-border/70 p-3 text-sm font-medium transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:bg-primary/[0.03] hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                  <a.icon className="size-4" aria-hidden />
                </span>
                {a.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </StaggerItem>
  );
}
