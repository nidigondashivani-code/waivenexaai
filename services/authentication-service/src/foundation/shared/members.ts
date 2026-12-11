import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service.js';

/**
 * Throws 400 MEMBER_NOT_FOUND unless every user id is an active member of the organization.
 * Used wherever a request references people (department heads, team managers, members…).
 */
export async function assertActiveMembers(prisma: PrismaService, organizationId: string, userIds: (string | null | undefined)[]) {
  const ids = [...new Set(userIds.filter((id): id is string => !!id))];
  if (ids.length === 0) return;
  const found = await prisma.membership.findMany({
    where: { organizationId, userId: { in: ids }, status: 'ACTIVE' },
    select: { userId: true },
  });
  const ok = new Set(found.map((m) => m.userId));
  const missing = ids.filter((id) => !ok.has(id));
  if (missing.length) {
    throw new BadRequestException({
      message: 'Some people are not active members of this organization',
      code: 'MEMBER_NOT_FOUND',
      details: { userIds: missing },
    });
  }
}
