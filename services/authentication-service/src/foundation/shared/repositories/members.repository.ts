import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { USER_SUMMARY_SELECT } from '../entities/user-summary.js';

/** Cross-module lookups of organization members and user summaries. */
@Injectable()
export class MembersRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** User ids among `userIds` that are ACTIVE members of the organization. */
  async activeMemberIds(organizationId: string, userIds: string[]): Promise<string[]> {
    const found = await this.prisma.membership.findMany({
      where: { organizationId, userId: { in: userIds }, status: 'ACTIVE' },
      select: { userId: true },
    });
    return found.map((m) => m.userId);
  }

  userSummaries(ids: string[]) {
    return this.prisma.user.findMany({ where: { id: { in: ids } }, select: USER_SUMMARY_SELECT });
  }
}
