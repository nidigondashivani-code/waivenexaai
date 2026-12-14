import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { DomainEventsService } from '../../common/events/domain-events.service.js';
import { AccessPolicyService } from '../../common/security/access-policy.service.js';
import { isValidCidr, parseCidr } from '../../common/security/ip.js';
import { isUniqueViolation } from '../../prisma/prisma-errors.js';
import type { BlockedIp } from '../../generated/prisma/client.js';
import { USER_SUMMARY_SELECT, toUserSummary } from '../shared/user-summary.js';
import { AuditService } from '../audit/audit.service.js';
import { assertNotSelfBlock } from './security-settings.service.js';
import type { CreateBlockedIpDto } from './dto/security.dto.js';

const MODULE = 'security';

/** Canonical form: "10.0.0.1" for a single address, "10.0.0.0/8" for ranges. */
function canonicalCidr(value: string): string {
  const p = parseCidr(value)!;
  const max = p.family === 'ipv4' ? 32 : 128;
  return p.prefix === max ? p.address.toLowerCase() : `${p.address.toLowerCase()}/${p.prefix}`;
}

/** Blocked IP addresses / ranges for an organization (enforced by AccessPolicyService on every request). */
@Injectable()
export class BlockedIpsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
    private readonly accessPolicy: AccessPolicyService,
  ) {}

  async list(organizationId: string) {
    const rows = await this.prisma.blockedIp.findMany({ where: { organizationId }, orderBy: { createdAt: 'desc' } });
    const creatorIds = [...new Set(rows.map((r) => r.createdById).filter((id): id is string => !!id))];
    const creators = creatorIds.length
      ? await this.prisma.user.findMany({ where: { id: { in: creatorIds } }, select: USER_SUMMARY_SELECT })
      : [];
    const byId = new Map(creators.map((u) => [u.id, u]));
    const now = Date.now();
    return {
      items: rows.map((r) => ({
        ...view(r),
        createdBy: toUserSummary(r.createdById ? byId.get(r.createdById) : null),
        active: !r.expiresAt || r.expiresAt.getTime() > now,
      })),
    };
  }

  async create(organizationId: string, userId: string | null, dto: CreateBlockedIpDto) {
    if (!isValidCidr(dto.cidr)) {
      throw new BadRequestException({ message: `Not a valid IP address or CIDR range: ${dto.cidr}`, code: 'INVALID_CIDR' });
    }
    const cidr = canonicalCidr(dto.cidr);
    assertNotSelfBlock(cidr);
    let row: BlockedIp;
    try {
      row = await this.prisma.blockedIp.create({
        data: { organizationId, cidr, reason: dto.reason ?? null, expiresAt: dto.expiresAt ?? null, createdById: userId },
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException({ message: `${cidr} is already blocked`, code: 'IP_ALREADY_BLOCKED' });
      throw err;
    }
    await this.accessPolicy.invalidate(organizationId);
    await this.audit.created(MODULE, 'BlockedIp', view(row), organizationId);
    this.events.publish('security.ip_blocked', organizationId, { id: row.id, cidr }, { target: { type: 'blocked_ip', id: row.id } });
    return view(row);
  }

  async remove(organizationId: string, id: string) {
    const row = await this.prisma.blockedIp.findFirst({ where: { id, organizationId } });
    if (!row) throw new NotFoundException({ message: 'Blocked IP not found', code: 'BLOCKED_IP_NOT_FOUND' });
    await this.prisma.blockedIp.delete({ where: { id } });
    await this.accessPolicy.invalidate(organizationId);
    await this.audit.deleted(MODULE, 'BlockedIp', view(row), organizationId);
    this.events.publish('security.ip_unblocked', organizationId, { id, cidr: row.cidr }, { target: { type: 'blocked_ip', id } });
    return { success: true };
  }
}

function view(r: BlockedIp) {
  return { id: r.id, cidr: r.cidr, reason: r.reason ?? null, expiresAt: r.expiresAt ?? null, createdAt: r.createdAt };
}
