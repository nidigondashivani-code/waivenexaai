import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useApiMutation, useOrg, qk, type Paginated } from "@/shared";
import type { AnnouncementBody, NotificationFilters, NotificationItem, NotificationPreferences, UpdatePreferencesBody } from "@/features/notifications/models/types";

/** Shared with the header bell: invalidating `[orgId, "notifications"]` refreshes its badge too. */
const MODULE = "notifications";

export function useNotifications(query: NotificationFilters & { page: number; pageSize: number }) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "list", query),
    queryFn: () =>
      api.get<Paginated<NotificationItem>>("/notifications", {
        page: query.page,
        pageSize: query.pageSize,
        search: query.search,
        category: query.category,
        severity: query.severity,
        unread: query.unread ? "true" : undefined,
      }),
    placeholderData: keepPreviousData,
  });
}

export function useUnreadCount() {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "unread-count"),
    queryFn: () => api.get<{ count: number }>("/notifications/unread-count"),
  });
}

export function useNotificationPreferences() {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "preferences"),
    queryFn: () => api.get<NotificationPreferences>("/notifications/preferences"),
  });
}

export function useNotificationMutations() {
  const { organizationId, api } = useOrg();
  const qc = useQueryClient();
  const invalidate = [qk(organizationId, MODULE)];
  return {
    markRead: useApiMutation<NotificationItem, NotificationItem>({
      mutationFn: (n) => api.post(`/notifications/${n.id}/read`),
      invalidate,
    }),
    markUnread: useApiMutation<NotificationItem, NotificationItem>({
      mutationFn: (n) => api.post(`/notifications/${n.id}/unread`),
      invalidate,
    }),
    markAllRead: useApiMutation<{ category?: string }, { count: number }>({
      mutationFn: (body) => api.post("/notifications/read-all", body),
      invalidate,
      success: (r) => (r.count ? `Marked ${r.count} notification${r.count === 1 ? "" : "s"} as read` : "You're all caught up"),
    }),
    remove: useApiMutation<NotificationItem, { success: boolean }>({
      mutationFn: (n) => api.delete(`/notifications/${n.id}`),
      invalidate,
      success: "Notification deleted",
    }),
    updatePreferences: useApiMutation<UpdatePreferencesBody, NotificationPreferences>({
      mutationFn: (body) => api.put("/notifications/preferences", body),
      success: "Notification preferences saved",
      onSuccess: (prefs) => qc.setQueryData(qk(organizationId, MODULE, "preferences"), prefs),
    }),
    announce: useApiMutation<AnnouncementBody, { recipients: number }>({
      mutationFn: (body) => api.post("/notifications/announcements", body),
      invalidate,
      success: (r) => `Announcement sent to ${r.recipients} ${r.recipients === 1 ? "person" : "people"}`,
    }),
  };
}
