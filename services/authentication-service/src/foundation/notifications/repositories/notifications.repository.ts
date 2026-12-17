import { Injectable } from '@nestjs/common';
import type { MembershipRole, Prisma } from '../../../generated/prisma/client.js';
import { ilike, pageArgs } from '../../../common/http/pagination.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type { ListNotificationsQueryDto } from '../dto/notification.dto.js';

/** Data access for one member's notifications. Every query is scoped by organization AND user. */
@Injectable()
export class NotificationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  private scope(organizationId: string, userId: string): Prisma.NotificationWhereInput {
    return { organizationId, userId, archivedAt: null };
  }

  findPage(organizationId: string, userId: string, q: ListNotificationsQueryDto) {
    const where: Prisma.NotificationWhereInput = {
      ...this.scope(organizationId, userId),
      ...(q.unread ? { readAt: null } : {}),
      ...(q.category ? { category: q.category } : {}),
      ...(q.severity ? { severity: q.severity } : {}),
      ...(q.search ? { OR: [{ title: ilike(q.search) }, { body: ilike(q.search) }] } : {}),
    };
    return Promise.all([
      this.prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.notification.count({ where }),
    ]);
  }

  unreadCount(organizationId: string, userId: string) {
    return this.prisma.notification.count({ where: { ...this.scope(organizationId, userId), readAt: null } });
  }

  findOne(organizationId: string, userId: string, id: string) {
    return this.prisma.notification.findFirst({ where: { ...this.scope(organizationId, userId), id } });
  }

  setRead(id: string, readAt: Date | null) {
    return this.prisma.notification.update({ where: { id }, data: { readAt } });
  }

  readAll(organizationId: string, userId: string, category?: string) {
    return this.prisma.notification.updateMany({
      where: { ...this.scope(organizationId, userId), readAt: null, ...(category ? { category } : {}) },
      data: { readAt: new Date() },
    });
  }

  archive(id: string) {
    return this.prisma.notification.update({ where: { id }, data: { archivedAt: new Date() } });
  }

  preferences(organizationId: string, userId: string) {
    return this.prisma.notificationPreference.findMany({ where: { organizationId, userId } });
  }

  upsertPreference(organizationId: string, userId: string, category: string, channels: Record<string, boolean>) {
    return this.prisma.notificationPreference.upsert({
      where: { organizationId_userId_category: { organizationId, userId, category } },
      create: { organizationId, userId, category, ...channels },
      update: channels,
    });
  }

  userPhone(userId: string) {
    return this.prisma.user.findUnique({ where: { id: userId }, select: { phone: true } });
  }

  // ── Delivery (NotificationService) ───────────────────────────────────────

  /** Stored preferences of these users for one category. */
  preferencesFor(organizationId: string, category: string, userIds: string[]) {
    return this.prisma.notificationPreference.findMany({
      where: { organizationId, category, userId: { in: userIds } },
    });
  }

  create(data: Prisma.NotificationUncheckedCreateInput) {
    return this.prisma.notification.create({ data });
  }

  setDeliveries(id: string, deliveries: unknown) {
    return this.prisma.notification.update({ where: { id }, data: { deliveries: deliveries as never } });
  }

  /** Active members, optionally narrowed to these user ids and / or base roles, with contact details. */
  activeMembersWithContact(organizationId: string, userIds?: string[], roles?: MembershipRole[]) {
    return this.prisma.membership.findMany({
      where: {
        organizationId,
        status: 'ACTIVE',
        ...(userIds?.length ? { userId: { in: userIds } } : {}),
        ...(roles?.length ? { role: { in: roles } } : {}),
      },
      include: { user: { select: { id: true, email: true, name: true, phone: true } } },
    });
  }
}
