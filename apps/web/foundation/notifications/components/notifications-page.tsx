"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Badge, Button, Tabs, TabsContent, TabsList, TabsTrigger } from "@wavenexa/ui-components";
import { Bell, Inbox, Megaphone, SlidersHorizontal } from "lucide-react";
import { PanelSkeleton } from "@/components/lazy";
import { PageShell, useActionParam, useCan } from "../../shared";
import { useUnreadCount } from "../api";
import { AnnouncementDialog } from "./announcement-dialog";
import { NotificationInbox } from "./notification-inbox";

// Only one tab shows at a time: the default tab stays in the page chunk, the others load when first opened.
const NotificationPreferencesPanel = dynamic(() => import("./notification-preferences").then((m) => m.NotificationPreferencesPanel), { loading: () => <PanelSkeleton rows={5} label="Loading preferences" /> });

type Tab = "inbox" | "preferences";

/** Notifications: full inbox and per-channel delivery preferences (`?tab=preferences`). */
export function NotificationsPage() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab: Tab = params.get("tab") === "preferences" ? "preferences" : "inbox";
  const canAnnounce = useCan("notification:manage");
  const [announceOpen, setAnnounceOpen] = React.useState(false);
  const unread = useUnreadCount().data?.count ?? 0;

  const openAnnounce = React.useCallback(() => setAnnounceOpen(true), []);
  useActionParam("announce", openAnnounce);

  const setTab = (next: string) => {
    const p = new URLSearchParams(params.toString());
    if (next === "preferences") p.set("tab", "preferences");
    else p.delete("tab");
    router.replace(p.size ? `${pathname}?${p}` : pathname, { scroll: false });
  };

  return (
    <PageShell
      title="Notifications"
      description="Everything that needs your attention, and how you want to hear about it."
      icon={<Bell />}
      permission="notification:read"
      actions={
        canAnnounce && (
          <Button leftIcon={<Megaphone />} onClick={openAnnounce}>
            Send announcement
          </Button>
        )
      }
    >
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList aria-label="Notifications sections">
          <TabsTrigger value="inbox">
            <Inbox aria-hidden /> Inbox
            {unread > 0 && (
              <Badge variant="default" size="sm" aria-label={`${unread} unread`}>
                {unread > 99 ? "99+" : unread}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="preferences">
            <SlidersHorizontal aria-hidden /> Preferences
          </TabsTrigger>
        </TabsList>
        <TabsContent value="inbox">
          <NotificationInbox />
        </TabsContent>
        <TabsContent value="preferences">
          <NotificationPreferencesPanel />
        </TabsContent>
      </Tabs>
      {canAnnounce && <AnnouncementDialog open={announceOpen} onOpenChange={setAnnounceOpen} />}
    </PageShell>
  );
}
