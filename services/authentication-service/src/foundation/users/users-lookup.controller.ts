import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { ilike } from '../../common/http/pagination.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { OrgId } from '../shared/org-param.js';
import { USER_SUMMARY_SELECT, toUserSummary } from '../shared/user-summary.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lightweight people lookup for pickers in every module (active members only, max 50). */
@ApiTags('users')
@ApiBearerAuth()
@Controller('organizations/:organizationId/users/lookup')
export class UsersLookupController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Permissions('member:read')
  @ApiOperation({ summary: 'Search active members by name / email, or resolve ?ids=a,b' })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'ids', required: false, description: 'Comma-separated user ids' })
  async lookup(@OrgId() organizationId: string, @Query('search') search?: string, @Query('ids') ids?: string) {
    const idList = (ids ?? '').split(',').map((s) => s.trim()).filter((s) => UUID.test(s)).slice(0, 100);
    const q = search?.trim().slice(0, 100);
    const memberships = await this.prisma.membership.findMany({
      where: {
        organizationId,
        status: 'ACTIVE',
        ...(idList.length ? { userId: { in: idList } } : {}),
        ...(q ? { user: { OR: [{ name: ilike(q) }, { email: ilike(q) }] } } : {}),
      },
      include: { user: { select: USER_SUMMARY_SELECT } },
      orderBy: { createdAt: 'asc' },
      take: idList.length ? 100 : 50,
    });
    return { users: memberships.map((m) => toUserSummary(m.user)!) };
  }
}
