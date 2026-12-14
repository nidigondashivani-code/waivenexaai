import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DomainEventsService } from '../../common/events/domain-events.service.js';
import { paginated } from '../../common/http/pagination.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import type {
  ListNotificationsQueryDto,
  SendAnnouncementDto,
  UpdateNotificationPreferencesDto,
} from './dto/notification.dto.js';
import {
  categoryDefinition,
  CHANNEL_NAMES,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CHANNELS,
  type ChannelSet,
  type NotificationChannel,
} from './notification-catalog.js';
import { NotificationService } from './notification.service.js';
import { NotificationsRepository } from './notifications.repository.js';
import { TwilioMessenger } from './twilio-messenger.js';

const MODULE = 'notifications';

interface NotificationRow {
  id: string;
  type: string;
  category: string;
  title: string;
  body: string | null;
  severity: string;
  link: string | null;
  readAt: Date | null;
  createdAt: Date;
}

export const toNotificationView = (n: NotificationRow) => ({
  id: n.id,
  type: n.type,
  category: n.category,
  title: n.title,
  body: n.body ?? null,
  severity: n.severity,
  link: n.link ?? null,
  readAt: n.readAt ?? null,
  createdAt: n.createdAt,
});

export interface ChannelAvailability {
  key: NotificationChannel;
  name: string;
  available: boolean;
  reason: string | null;
}

/**
 * The current member's notification center (list, unread count, read / unread / archive) and
 * their per-category channel preferences, plus organization announcements.
 */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly repo: NotificationsRepository,
    private readonly prisma: PrismaService,
    private readonly notifier: NotificationService,
    private readonly twilio: TwilioMessenger,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
  ) {}

  async list(organizationId: string, userId: string, q: ListNotificationsQueryDto) {
    const [rows, total] = await this.repo.findPage(organizationId, userId, q);
    return paginated(rows.map(toNotificationView), total, q);
  }

  async unreadCount(organizationId: string, userId: string) {
    return { count: await this.repo.unreadCount(organizationId, userId) };
  }

  async markRead(organizationId: string, userId: string, id: string, read: boolean) {
    const n = await this.require(organizationId, userId, id);
    if (!!n.readAt === read) return toNotificationView(n);
    return toNotificationView(await this.repo.setRead(id, read ? new Date() : null));
  }

  async readAll(organizationId: string, userId: string, category?: string) {
    const { count } = await this.repo.readAll(organizationId, userId, category);
    return { count };
  }

  async remove(organizationId: string, userId: string, id: string) {
    await this.require(organizationId, userId, id);
    await this.repo.archive(id);
    return { success: true };
  }

  // ── Preferences ────────────────────────────────────────────────────────────

  async preferences(organizationId: string, userId: string) {
    const [rows, channels] = await Promise.all([this.repo.preferences(organizationId, userId), this.channels(userId)]);
    const byCategory = new Map(rows.map((r) => [r.category, r]));
    return {
      channels,
      categories: NOTIFICATION_CATEGORIES.map((c) => {
        const saved = byCategory.get(c.key);
        return {
          key: c.key,
          name: c.name,
          description: c.description,
          channels: Object.fromEntries(NOTIFICATION_CHANNELS.map((ch) => [ch, saved ? saved[ch] : c.defaults[ch]])) as ChannelSet,
        };
      }),
    };
  }

  async updatePreferences(organizationId: string, userId: string, dto: UpdateNotificationPreferencesDto) {
    const available = new Map((await this.channels(userId)).map((c) => [c.key, c]));
    for (const entry of dto.categories) {
      for (const [ch, value] of Object.entries(entry.channels ?? {})) {
        if (!(NOTIFICATION_CHANNELS as readonly string[]).includes(ch) || typeof value !== 'boolean') {
          throw new BadRequestException({ message: `Unknown channel setting "${ch}"`, code: 'VALIDATION_FAILED' });
        }
        const info = available.get(ch as NotificationChannel)!;
        if (value && !info.available) {
          throw new BadRequestException({
            message: `${info.name} notifications are not available: ${info.reason}`,
            code: 'NOTIFICATION_CHANNEL_UNAVAILABLE',
            details: { channel: ch },
          });
        }
      }
    }
    const before = await this.preferences(organizationId, userId);
    const current = new Map(before.categories.map((c) => [c.key, c.channels]));
    for (const entry of dto.categories) {
      const merged = { ...(current.get(entry.key) ?? categoryDefinition(entry.key).defaults), ...entry.channels } as ChannelSet;
      await this.repo.upsertPreference(organizationId, userId, entry.key, merged);
    }
    const after = await this.preferences(organizationId, userId);
    const snapshot = (p: typeof before) => ({ id: userId, ...Object.fromEntries(p.categories.map((c) => [c.key, c.channels])) });
    await this.audit.updated(MODULE, 'NotificationPreference', snapshot(before), snapshot(after), organizationId);
    return after;
  }

  /** Which channels this user can turn on, and why not. */
  private async channels(userId: string): Promise<ChannelAvailability[]> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { phone: true } });
    const phone = !!user?.phone;
    const messaging = (ch: 'sms' | 'whatsapp'): Pick<ChannelAvailability, 'available' | 'reason'> =>
      !this.twilio.isConfigured(ch)
        ? { available: false, reason: `${CHANNEL_NAMES[ch]} delivery is not configured for this platform. Ask your administrator to set up Twilio.` }
        : !phone
          ? { available: false, reason: 'Add a phone number to your profile to receive messages.' }
          : { available: true, reason: null };
    const state: Record<NotificationChannel, Pick<ChannelAvailability, 'available' | 'reason'>> = {
      inApp: { available: true, reason: null },
      email: { available: true, reason: null },
      sms: messaging('sms'),
      push: { available: false, reason: 'Push notifications need the mobile or desktop app, which is not available yet.' },
      whatsapp: messaging('whatsapp'),
    };
    return NOTIFICATION_CHANNELS.map((key) => ({ key, name: CHANNEL_NAMES[key], ...state[key] }));
  }

  // ── Announcements ──────────────────────────────────────────────────────────

  async announce(organizationId: string, senderId: string, dto: SendAnnouncementDto) {
    const roles = dto.roles?.length ? dto.roles : (['OWNER', 'ADMIN', 'MANAGER', 'MEMBER', 'VIEWER'] as const);
    const result = await this.notifier.notify({
      organizationId,
      roles: [...roles],
      category: 'system',
      type: 'notification.announcement',
      title: dto.title,
      body: dto.body ?? null,
      severity: dto.severity ?? 'INFO',
      link: dto.link ?? null,
      data: { senderId },
    });
    const id = result.notificationIds[0] ?? organizationId;
    await this.audit.record('CREATE', {
      module: MODULE,
      entityType: 'Announcement',
      entityId: id,
      after: { id, title: dto.title, severity: dto.severity ?? 'INFO', roles, recipients: result.recipients },
      organizationId,
    });
    this.events.publish('notification.announcement', organizationId, { title: dto.title, recipients: result.recipients });
    return { recipients: result.recipients };
  }

  private async require(organizationId: string, userId: string, id: string) {
    const n = await this.repo.findOne(organizationId, userId, id);
    if (!n) throw new NotFoundException({ message: 'Notification not found', code: 'NOTIFICATION_NOT_FOUND' });
    return n;
  }
}
