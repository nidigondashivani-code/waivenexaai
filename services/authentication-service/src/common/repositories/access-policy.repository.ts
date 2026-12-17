import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

/** Organization security settings, blocked IPs and user 2FA state, read by AccessPolicyService. */
@Injectable()
export class AccessPolicyRepository {
  constructor(private readonly prisma: PrismaService) {}

  securitySettings(organizationId: string) {
    return this.prisma.securitySettings.findUnique({ where: { organizationId } });
  }

  blockedIps(organizationId: string) {
    return this.prisma.blockedIp.findMany({ where: { organizationId } });
  }

  async userMfaEnabledAt(userId: string): Promise<Date | null> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { mfaEnabledAt: true } });
    return user?.mfaEnabledAt ?? null;
  }
}
