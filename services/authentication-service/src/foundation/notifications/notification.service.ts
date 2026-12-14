import { Injectable, Logger } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service.js';
import { PermissionResolver } from '../../common/rbac/permission-resolver.service.js';
import type { Role } from '../../common/rbac/rbac.js';
import { MailService } from '../../mail/mail.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  categoryDefinition,
  NOTIFICATION_CHANNELS,
  type ChannelSet,
  type DeliveryRecord,
  type Severity,
} from './notification-catalog.js';
import { TwilioMessenger } from './twilio-messenger.js';

export interface NotifyInput {
  organizationId: string;
  /** Explicit recipients (must be active members). */
  userIds?: string[];
  /** Every active member holding this effective permission. */
  permission?: string;
  /** Every active member with one of these base roles. */
  roles?: Role[];
  /** Never notify these users (e.g. the person who performed the action). */
  excludeUserIds?: (string | null | undefined)[];
  /** Preference category, see notification-catalog.ts */
  category: string;
  /** Event type, e.g. "user.invited" */
  type: string;
  title: string;
  body?: string | null;
  severity?: Severity;
  /** In-app path, e.g. "/dashboard/users" */
  link?: string | null;
  data?: Record<string, unknown> | null;
}

export interface NotifyResult {
  recipients: number;
  notificationIds: string[];
}

interface Recipient {
  userId: string;
  email: string;
  name: string;
  phone: string | null;
}

/**
 * The one way to notify people. Resolves recipients (explicit ids, base roles and/or an effective
 * permission; always intersected with the organization's active members), writes one Notification
 * row per recipient and delivers it on every channel the recipient enabled for the category:
 *   in-app (the row itself) · email (MailService) · SMS / WhatsApp (Twilio, when configured) · push
 * (no provider yet: recorded as not_configured). Each attempt is recorded in `deliveries`.
 * Delivery failures never throw: one bad phone number must not block the other recipients.
 */
@Injectable()
export class NotificationService {
  private readonly logger = new Logger('Notifications');

  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionResolver,
    private readonly mail: MailService,
    private readonly twilio: TwilioMessenger,
    private readonly config: AppConfigService,
  ) {}

  async notify(input: NotifyInput): Promise<NotifyResult> {
    const recipients = await this.resolveRecipients(input);
    if (recipients.length === 0) return { recipients: 0, notificationIds: [] };

    const prefs = await this.prisma.notificationPreference.findMany({
      where: { organizationId: input.organizationId, category: input.category, userId: { in: recipients.map((r) => r.userId) } },
    });
    const byUser = new Map(prefs.map((p) => [p.userId, p]));
    const defaults = categoryDefinition(input.category).defaults;

    const ids: string[] = [];
    for (const r of recipients) {
      const p = byUser.get(r.userId);
      const channels = Object.fromEntries(NOTIFICATION_CHANNELS.map((c) => [c, p ? p[c] : defaults[c]])) as ChannelSet;
      try {
        ids.push(await this.deliverTo(r, channels, input));
      } catch (err) {
        this.logger.error(`Failed to notify ${r.userId} (${input.type}): ${(err as Error).message}`);
      }
    }
    return { recipients: ids.length, notificationIds: ids };
  }

  private async deliverTo(r: Recipient, channels: ChannelSet, input: NotifyInput): Promise<string> {
    const row = await this.prisma.notification.create({
      data: {
        organizationId: input.organizationId,
        userId: r.userId,
        type: input.type,
        category: input.category,
        title: input.title,
        body: input.body ?? null,
        severity: input.severity ?? 'INFO',
        link: input.link ?? null,
        data: (input.data ?? undefined) as never,
        // In-app turned off: keep the record (and its delivery log) out of the notification center.
        archivedAt: channels.inApp ? null : new Date(),
      },
    });

    const deliveries: DeliveryRecord[] = [];
    const at = () => new Date().toISOString();
    const text = [input.body, input.link ? `${this.config.frontendUrl}${input.link}` : null].filter(Boolean).join('\n\n');

    if (channels.email) {
      try {
        await this.mail.send({
          to: r.email,
          subject: input.title,
          text: `Hi ${r.name},\n\n${input.title}${text ? `\n\n${text}` : ''}\n\nManage notification preferences: ${this.config.frontendUrl}/dashboard/notifications?tab=preferences`,
          kind: 'notification',
          actionUrl: input.link ? `${this.config.frontendUrl}${input.link}` : undefined,
        });
        deliveries.push({ channel: 'email', status: 'sent', at: at() });
      } catch (err) {
        deliveries.push({ channel: 'email', status: 'failed', error: (err as Error).message, at: at() });
      }
    }
    for (const channel of ['sms', 'whatsapp'] as const) {
      if (!channels[channel]) continue;
      if (!this.twilio.isConfigured(channel)) {
        deliveries.push({ channel, status: 'not_configured', at: at() });
      } else if (!r.phone) {
        deliveries.push({ channel, status: 'skipped', error: 'No phone number on the profile', at: at() });
      } else {
        try {
          await this.twilio.send(channel, r.phone, `${input.title}${input.body ? `\n${input.body}` : ''}`);
          deliveries.push({ channel, status: 'sent', at: at() });
        } catch (err) {
          deliveries.push({ channel, status: 'failed', error: (err as Error).message, at: at() });
        }
      }
    }
    if (channels.push) deliveries.push({ channel: 'push', status: 'not_configured', at: at() });

    if (deliveries.length) {
      await this.prisma.notification.update({ where: { id: row.id }, data: { deliveries: deliveries as never } });
    }
    return row.id;
  }

  private async resolveRecipients(input: NotifyInput): Promise<Recipient[]> {
    if (!input.userIds?.length && !input.roles?.length && !input.permission) return [];
    const members = await this.prisma.membership.findMany({
      where: {
        organizationId: input.organizationId,
        status: 'ACTIVE',
        ...(input.userIds?.length ? { userId: { in: input.userIds } } : {}),
        ...(input.roles?.length ? { role: { in: input.roles } } : {}),
      },
      include: { user: { select: { id: true, email: true, name: true, phone: true } } },
    });
    const exclude = new Set(input.excludeUserIds?.filter(Boolean));
    const out: Recipient[] = [];
    for (const m of members) {
      if (exclude.has(m.userId)) continue;
      if (input.permission) {
        const effective = await this.permissions.forMember(input.organizationId, m.userId, m.role);
        if (!effective.has(input.permission)) continue;
      }
      out.push({ userId: m.userId, email: m.user.email, name: m.user.name, phone: m.user.phone ?? null });
    }
    return out;
  }
}
