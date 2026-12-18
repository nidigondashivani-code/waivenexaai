import type { SystemRole } from "@/shared/models/types";

export type NotificationSeverity = "INFO" | "SUCCESS" | "WARNING" | "CRITICAL";

export const NOTIFICATION_SEVERITIES: NotificationSeverity[] = ["INFO", "SUCCESS", "WARNING", "CRITICAL"];

export const SEVERITY_LABELS: Record<NotificationSeverity, string> = {
  INFO: "Info",
  SUCCESS: "Success",
  WARNING: "Warning",
  CRITICAL: "Critical",
};

/** Same shape as the header bell's `NotificationItem`. */
export interface NotificationItem {
  id: string;
  type: string;
  category: string;
  title: string;
  body: string | null;
  severity: NotificationSeverity;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export type NotificationChannel = "inApp" | "email" | "sms" | "push" | "whatsapp";

export interface NotificationChannelInfo {
  key: NotificationChannel;
  name: string;
  available: boolean;
  /** Why the channel can't be used (shown when `available` is false). */
  reason: string | null;
}

export interface NotificationCategoryPreference {
  key: string;
  name: string;
  description: string;
  channels: Record<NotificationChannel, boolean>;
}

export interface NotificationPreferences {
  channels: NotificationChannelInfo[];
  categories: NotificationCategoryPreference[];
}

export type UpdatePreferencesBody = {
  categories: { key: string; channels: Partial<Record<NotificationChannel, boolean>> }[];
};

export const NOTIFICATION_CATEGORIES: { value: string; label: string }[] = [
  { value: "security", label: "Security" },
  { value: "team", label: "Team" },
  { value: "developer", label: "Developer" },
  { value: "integrations", label: "Integrations" },
  { value: "billing", label: "Billing" },
  { value: "system", label: "System" },
];

export const categoryLabel = (key: string) => NOTIFICATION_CATEGORIES.find((c) => c.value === key)?.label ?? key;

export interface NotificationFilters {
  search?: string;
  category?: string;
  severity?: NotificationSeverity;
  unread?: boolean;
}

export type AnnouncementBody = {
  title: string;
  body?: string;
  severity?: NotificationSeverity;
  link?: string;
  roles?: SystemRole[];
};
