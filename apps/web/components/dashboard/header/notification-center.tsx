"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Button, Popover, PopoverContent, PopoverTrigger, SimpleTooltip, Skeleton, cn } from "@wavenexa/ui-components";
import { AlertTriangle, Bell, BellOff, CheckCheck, CircleCheck, Info, OctagonAlert } from "lucide-react";
import { routes } from "@/config/routes";
import { TimeAgo } from "@/foundation/shared/components/display";
import { useApiMutation } from "@/foundation/shared/hooks/use-api-mutation";
import { useOrg } from "@/foundation/shared/hooks/use-organization";
import { qk } from "@/foundation/shared/services/api";
import type { Paginated } from "@/foundation/shared/types";

export interface NotificationItem {
  id: string;
  type: string;
  category: string;
  title: string;
  body: string | null;
  severity: "INFO" | "SUCCESS" | "WARNING" | "CRITICAL";
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export const SEVERITY_ICON = {
  INFO: { icon: Info, className: "bg-info/12 text-info-700" },
  SUCCESS: { icon: CircleCheck, className: "bg-success/12 text-success-700" },
  WARNING: { icon: AlertTriangle, className: "bg-warning/15 text-warning-700" },
  CRITICAL: { icon: OctagonAlert, className: "bg-destructive/12 text-destructive" },
} as const;

/** Header bell: unread badge (polled every minute), latest notifications, mark as read. */
export function NotificationCenter() {
  const { organizationId, api } = useOrg();
  const [open, setOpen] = React.useState(false);
  const count = useQuery({
    queryKey: qk(organizationId, "notifications", "unread-count"),
    queryFn: () => api.get<{ count: number }>("/notifications/unread-count"),
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
  const list = useQuery({
    queryKey: qk(organizationId, "notifications", "center"),
    queryFn: () => api.get<Paginated<NotificationItem>>("/notifications", { pageSize: 8, page: 1 }),
    enabled: open,
  });
  const invalidate = [qk(organizationId, "notifications")];
  const markRead = useApiMutation({ mutationFn: (id: string) => api.post(`/notifications/${id}/read`), invalidate });
  const markAll = useApiMutation({ mutationFn: () => api.post("/notifications/read-all"), invalidate, success: "All caught up" });
  const unread = count.data?.count ?? 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <SimpleTooltip content="Notifications">
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon-sm" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
            <Bell />
            {unread > 0 && (
              <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-4 text-white animate-in zoom-in-50">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </Button>
        </PopoverTrigger>
      </SimpleTooltip>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <p className="text-sm font-bold">Notifications</p>
          <Button variant="ghost" size="xs" leftIcon={<CheckCheck />} disabled={!unread} loading={markAll.isPending} onClick={() => markAll.mutate()}>
            Mark all read
          </Button>
        </div>
        <div className="max-h-96 overflow-y-auto scrollbar-thin">
          {list.isLoading ? (
            <div className="grid gap-3 p-4">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : !list.data?.items.length ? (
            <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
              <BellOff className="size-6 text-muted-foreground" aria-hidden />
              <p className="text-sm font-semibold">You&apos;re all caught up</p>
              <p className="text-xs text-muted-foreground">New invitations, security alerts and billing updates appear here.</p>
            </div>
          ) : (
            <ul>
              {list.data.items.map((n) => {
                const sev = SEVERITY_ICON[n.severity] ?? SEVERITY_ICON.INFO;
                const body = (
                  <>
                    <span className={cn("mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg", sev.className)}>
                      <sev.icon className="size-3.5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-sm", !n.readAt && "font-semibold")}>{n.title}</span>
                      {n.body && <span className="line-clamp-2 block text-xs text-muted-foreground">{n.body}</span>}
                      <TimeAgo value={n.createdAt} className="mt-0.5 block text-2xs text-muted-foreground" />
                    </span>
                    {!n.readAt && <span aria-label="Unread" className="mt-2 size-2 shrink-0 rounded-full bg-primary" />}
                  </>
                );
                const cls = "flex w-full gap-3 border-b border-border px-4 py-3 text-left transition-colors last:border-0 hover:bg-muted/50";
                const onClick = () => {
                  if (!n.readAt) markRead.mutate(n.id);
                  setOpen(false);
                };
                return (
                  <li key={n.id}>
                    {n.link ? (
                      <Link href={n.link} className={cls} onClick={onClick}>
                        {body}
                      </Link>
                    ) : (
                      <button type="button" className={cls} onClick={onClick}>
                        {body}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="border-t border-border p-2">
          <Button asChild variant="ghost" size="sm" fullWidth>
            <Link href={routes.notifications} onClick={() => setOpen(false)}>
              View all notifications
            </Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
