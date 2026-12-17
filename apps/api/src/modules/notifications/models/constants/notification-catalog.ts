/**
 * Notification categories and delivery channels. Categories are what users configure in their
 * preferences; every notification belongs to exactly one. Business modules add their own categories
 * here (e.g. "voice") and then call `NotificationService.notify({ category: 'voice', … })`.
 */
export const NOTIFICATION_CHANNELS = ['inApp', 'email', 'sms', 'push', 'whatsapp'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];
export type ChannelSet = Record<NotificationChannel, boolean>;

export const CHANNEL_NAMES: Record<NotificationChannel, string> = {
  inApp: 'In-app',
  email: 'Email',
  sms: 'SMS',
  push: 'Push',
  whatsapp: 'WhatsApp',
};

export interface NotificationCategoryDefinition {
  key: string;
  name: string;
  description: string;
  /** Channels used until the user saves their own preference for the category. */
  defaults: ChannelSet;
}

const channels = (email: boolean): ChannelSet => ({ inApp: true, email, sms: false, push: false, whatsapp: false });

export const NOTIFICATION_CATEGORIES: readonly NotificationCategoryDefinition[] = [
  {
    key: 'security',
    name: 'Security',
    description: 'Security policy changes, blocked IPs, revoked sessions and role or permission changes.',
    defaults: channels(true),
  },
  {
    key: 'team',
    name: 'People & teams',
    description: 'Invitations, new members and changes to your own role.',
    defaults: channels(false),
  },
  {
    key: 'developer',
    name: 'Developer',
    description: 'API keys generated or revoked and webhooks disabled after failures.',
    defaults: channels(true),
  },
  {
    key: 'integrations',
    name: 'Integrations',
    description: 'Apps connected or disconnected and integrations that stop working.',
    defaults: channels(true),
  },
  {
    key: 'billing',
    name: 'Billing',
    description: 'Plan changes, invoices, failed payments and usage limits.',
    defaults: channels(true),
  },
  {
    key: 'system',
    name: 'Announcements & system',
    description: 'Announcements from your administrators and platform notices.',
    defaults: channels(false),
  },
];

const BY_KEY = new Map(NOTIFICATION_CATEGORIES.map((c) => [c.key, c]));
export const NOTIFICATION_CATEGORY_KEYS: readonly string[] = NOTIFICATION_CATEGORIES.map((c) => c.key);

export function categoryDefinition(key: string): NotificationCategoryDefinition {
  return BY_KEY.get(key) ?? BY_KEY.get('system')!;
}

export const NOTIFICATION_SEVERITIES = ['INFO', 'SUCCESS', 'WARNING', 'CRITICAL'] as const;
export type Severity = (typeof NOTIFICATION_SEVERITIES)[number];

/** One entry of `Notification.deliveries`. */
export interface DeliveryRecord {
  channel: Exclude<NotificationChannel, 'inApp'>;
  status: 'sent' | 'failed' | 'skipped' | 'not_configured';
  error?: string;
  at: string;
}
