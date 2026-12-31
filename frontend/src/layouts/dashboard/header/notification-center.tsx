import * as React from "react";
import { Link } from "@/shared/controllers/router";
import { useQuery } from "@tanstack/react-query";
import { Button, SimpleTooltip } from "@wavenexa/ui";
import { AlertTriangle, Bell, CircleCheck, Info, OctagonAlert } from "lucide-react";
import { routes } from "@/config/routes";
import { useOrg } from "@/shared/services/hooks/use-organization";
import { qk } from "@/shared/services/api";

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

/** Header bell: shows unread count badge and opens the Notifications page on click. */
export function NotificationCenter() {
  const { organizationId, api } = useOrg();
  const count = useQuery({
    queryKey: qk(organizationId, "notifications", "unread-count"),
    queryFn: () => api.get<{ count: number }>("/notifications/unread-count"),
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
  const unread = count.data?.count ?? 0;

  return (
    <SimpleTooltip content={unread ? `Notifications (${unread} unread)` : "Notifications"}>
      <Button asChild variant="ghost" size="icon-sm" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
        <Link href={routes.notifications}>
          <Bell />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-4 text-white animate-in zoom-in-50">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Link>
      </Button>
    </SimpleTooltip>
  );
}
