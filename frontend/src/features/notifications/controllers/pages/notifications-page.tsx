import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "@/shared/controllers/router";
import { Badge, Button, Tabs, TabsContent, TabsList, TabsTrigger } from "@wavenexa/ui";
import { Bell, Inbox, Megaphone, SlidersHorizontal } from "lucide-react";
import { PageShell, useActionParam, useCan, lazyOverlay, lazySection } from "@/shared";
import { useUnreadCount } from "@/features/notifications/services/api";
import { NotificationInbox } from "@/features/notifications/views/components/notification-inbox";

const NotificationPreferencesPanel = lazySection(() => import("@/features/notifications/views/components/notification-preferences").then((m) => m.NotificationPreferencesPanel));
const AnnouncementDialog = lazyOverlay(() => import("@/features/notifications/views/components/announcement-dialog").then((m) => m.AnnouncementDialog), (p) => p.open);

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
