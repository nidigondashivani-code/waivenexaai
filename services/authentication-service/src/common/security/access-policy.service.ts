import { ForbiddenException, Injectable } from '@nestjs/common';
import { CacheService } from '../cache/cache.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ipMatches } from './ip.js';

interface CachedPolicy {
  require2fa: boolean;
  ipAllowlist: string[];
  blocked: { cidr: string; expiresAt: string | null }[];
}

const TTL_SECONDS = 60;

/**
 * Organization-level access rules applied to every request scoped to an organization
 * (by MembershipResolver, so they cover users and API keys alike):
 *   - blocked IPs / ranges           → 403 IP_BLOCKED
 *   - IP allowlist (when configured) → 403 IP_NOT_ALLOWED
 *   - required 2FA (users only)      → 403 MFA_REQUIRED
 */
@Injectable()
export class AccessPolicyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  async assert(organizationId: string, ip: string | null, userId: string | null): Promise<void> {
    const policy = await this.policy(organizationId);
    const now = Date.now();
    const blocked = policy.blocked.filter((b) => !b.expiresAt || Date.parse(b.expiresAt) > now).map((b) => b.cidr);
    if (ipMatches(ip, blocked)) {
      throw new ForbiddenException({ message: 'Access from your IP address is blocked', code: 'IP_BLOCKED' });
    }
    if (policy.ipAllowlist.length > 0 && !ipMatches(ip, policy.ipAllowlist)) {
      throw new ForbiddenException({
        message: "Your IP address is not on this organization's allowlist",
        code: 'IP_NOT_ALLOWED',
      });
    }
    if (policy.require2fa && userId && !(await this.hasMfa(userId))) {
      throw new ForbiddenException({
        message: 'This organization requires two-factor authentication. Turn it on in your security settings.',
        code: 'MFA_REQUIRED',
      });
    }
  }

  /** Call after changing security settings or the blocked-IP list. */
  invalidate(organizationId: string): Promise<void> {
    return this.cache.del(`secpol:${organizationId}`);
  }

  /** Call after a user turns 2FA on or off. */
  invalidateUser(userId: string): Promise<void> {
    return this.cache.del(`mfa:${userId}`);
  }

  private policy(organizationId: string): Promise<CachedPolicy> {
    return this.cache.wrap(`secpol:${organizationId}`, TTL_SECONDS, async () => {
      const [settings, blocked] = await Promise.all([
        this.prisma.securitySettings.findUnique({ where: { organizationId } }),
        this.prisma.blockedIp.findMany({ where: { organizationId } }),
      ]);
      return {
        require2fa: settings?.require2fa ?? false,
        ipAllowlist: settings?.ipAllowlist ?? [],
        blocked: blocked.map((b) => ({ cidr: b.cidr, expiresAt: b.expiresAt?.toISOString() ?? null })),
      };
    });
  }

  private async hasMfa(userId: string): Promise<boolean> {
    return this.cache.wrap(`mfa:${userId}`, TTL_SECONDS, async () => {
      const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { mfaEnabledAt: true } });
      return !!user?.mfaEnabledAt;
    });
  }
}
