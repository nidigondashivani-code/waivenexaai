import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RequestContext } from '../../common/context/request-context.js';
import { DomainEventsService } from '../../common/events/domain-events.service.js';
import { AccessPolicyService } from '../../common/security/access-policy.service.js';
import { EncryptionService } from '../../common/security/encryption.service.js';
import { ipMatches, isValidCidr, normalizeIp } from '../../common/security/ip.js';
import type { Prisma, SecuritySettings } from '../../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { discoverOidc } from './oidc-discovery.js';
import { AppConfigService } from '../../config/app-config.service.js';
import type {
  UpdateAuthenticationPolicyDto,
  UpdateDomainsDto,
  UpdateIpAllowlistDto,
  UpdateSsoDto,
} from './dto/security.dto.js';

const MODULE = 'security';

export const DEFAULT_SECURITY_SETTINGS = {
  require2fa: false,
  passwordMinLength: 12,
  passwordRequireUpper: true,
  passwordRequireLower: true,
  passwordRequireNumber: true,
  passwordRequireSymbol: false,
  passwordExpiryDays: null as number | null,
  sessionTimeoutMinutes: null as number | null,
  maxSessionsPerUser: null as number | null,
  allowedDomains: [] as string[],
  ipAllowlist: [] as string[],
  allowedLoginMethods: ['password', 'google', 'microsoft', 'github'],
  ssoEnabled: false,
  ssoProtocol: null as string | null,
  ssoIssuer: null as string | null,
  ssoClientId: null as string | null,
  ssoClientSecretEnc: null as string | null,
  ssoMetadataUrl: null as string | null,
  ssoAutoProvision: false,
  ssoEnforced: false,
};

type SettingsRow = typeof DEFAULT_SECURITY_SETTINGS & { organizationId: string; updatedAt: Date | null };

/** API shape: every policy, never the SSO client secret (only whether one is stored). */
export function toSecurityView(s: SettingsRow) {
  const { ssoClientSecretEnc, ...rest } = s;
  return { ...rest, ssoClientSecretSet: !!ssoClientSecretEnc };
}
export type SecuritySettingsView = ReturnType<typeof toSecurityView>;

/** Audit-safe snapshot (secret redacted to a flag). */
const auditable = (s: SettingsRow) => ({ id: s.organizationId, ...toSecurityView(s), updatedAt: undefined });

/**
 * Organization security policies (SecuritySettings): 2FA requirement, password policy, sessions,
 * login methods, email domains, IP allowlist and SSO. Every change is audited, published as
 * `security.settings_updated` and clears the cached access policy.
 */
@Injectable()
export class SecuritySettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
    private readonly accessPolicy: AccessPolicyService,
    private readonly encryption: EncryptionService,
    private readonly config: AppConfigService,
  ) {}

  async row(organizationId: string): Promise<SettingsRow> {
    const row = await this.prisma.securitySettings.findUnique({ where: { organizationId } });
    return row ?? { organizationId, ...DEFAULT_SECURITY_SETTINGS, updatedAt: null };
  }

  async get(organizationId: string) {
    const [row, org] = await Promise.all([
      this.row(organizationId),
      this.prisma.organization.findUnique({ where: { id: organizationId }, select: { slug: true } }),
    ]);
    return {
      ...toSecurityView(row),
      currentIp: requesterIp(),
      /** Register this redirect URI with the identity provider; members start sign-in at signInUrl. */
      ssoRedirectUri: `${this.config.apiPublicUrl}/sso/callback`,
      ssoSignInUrl: org ? `${this.config.apiPublicUrl}/sso/${org.slug}/start` : null,
    };
  }

  async updateAuthentication(organizationId: string, userId: string | null, dto: UpdateAuthenticationPolicyDto) {
    if (dto.require2fa === true && userId) {
      // Turning on required 2FA without having it yourself would lock you out on the next request.
      const me = await this.prisma.user.findUnique({ where: { id: userId }, select: { mfaEnabledAt: true } });
      if (!me?.mfaEnabledAt) {
        throw new ConflictException({
          message: 'Turn on two-factor authentication for your own account before requiring it for everyone',
          code: 'MFA_REQUIRED_FOR_REQUESTER',
        });
      }
    }
    if (dto.allowedLoginMethods?.includes('sso')) {
      const current = await this.row(organizationId);
      if (!current.ssoEnabled) {
        throw new BadRequestException({ message: 'Configure and enable SSO before allowing SSO sign-in', code: 'SSO_NOT_CONFIGURED' });
      }
    }
    const patch: Prisma.SecuritySettingsUncheckedUpdateInput = {};
    for (const key of [
      'require2fa',
      'passwordMinLength',
      'passwordRequireUpper',
      'passwordRequireLower',
      'passwordRequireNumber',
      'passwordRequireSymbol',
      'passwordExpiryDays',
      'sessionTimeoutMinutes',
      'maxSessionsPerUser',
      'allowedLoginMethods',
    ] as const) {
      if (dto[key] !== undefined) (patch as Record<string, unknown>)[key] = dto[key];
    }
    return this.write(organizationId, patch, 'authentication');
  }

  async updateIpAllowlist(organizationId: string, dto: UpdateIpAllowlistDto) {
    const invalid = dto.ipAllowlist.filter((c) => !isValidCidr(c));
    if (invalid.length) {
      throw new BadRequestException({ message: `Not a valid IP address or CIDR range: ${invalid.join(', ')}`, code: 'INVALID_CIDR', details: { invalid } });
    }
    const ip = requesterIp();
    if (dto.ipAllowlist.length > 0 && ip && !ipMatches(ip, dto.ipAllowlist)) {
      throw new ConflictException({
        message: `This allowlist does not include your current IP address (${ip}), so saving it would lock you out. Add it first.`,
        code: 'IP_ALLOWLIST_WOULD_LOCK_OUT',
        details: { currentIp: ip },
      });
    }
    return this.write(organizationId, { ipAllowlist: dto.ipAllowlist }, 'IP allowlist');
  }

  async updateDomains(organizationId: string, dto: UpdateDomainsDto) {
    const view = await this.write(organizationId, { allowedDomains: dto.allowedDomains }, 'allowed domains');
    // Organization settings carry the same rule for the invitation flow: keep both in step.
    await this.prisma.organizationSettings.upsert({
      where: { organizationId },
      create: { organizationId, allowedEmailDomains: dto.allowedDomains },
      update: { allowedEmailDomains: dto.allowedDomains },
    });
    return view;
  }

  async updateSso(organizationId: string, dto: UpdateSsoDto) {
    if (dto.protocol === 'saml') {
      throw new BadRequestException({
        message: 'SAML single sign-on is not available yet. Use OpenID Connect (OIDC).',
        code: 'SSO_PROTOCOL_NOT_SUPPORTED',
      });
    }
    const current = await this.row(organizationId);
    if (!dto.clientSecret && !current.ssoClientSecretEnc) {
      throw new BadRequestException({ message: 'Enter the client secret from your identity provider', code: 'SSO_CLIENT_SECRET_REQUIRED' });
    }
    const enabled = dto.enabled ?? true;
    if (dto.enforced && !enabled) {
      throw new BadRequestException({ message: 'SSO must be enabled to enforce it', code: 'SSO_NOT_ENABLED' });
    }
    const discovery = await discoverOidc(dto.issuer);
    const methods = new Set(current.allowedLoginMethods);
    if (enabled) methods.add('sso');
    else methods.delete('sso');
    const view = await this.write(
      organizationId,
      {
        ssoProtocol: 'oidc',
        ssoIssuer: discovery.issuer,
        ssoClientId: dto.clientId,
        ...(dto.clientSecret ? { ssoClientSecretEnc: this.encryption.encrypt(dto.clientSecret) } : {}),
        ssoMetadataUrl: discovery.discoveryUrl,
        ssoEnabled: enabled,
        ssoAutoProvision: dto.autoProvision ?? current.ssoAutoProvision,
        ssoEnforced: enabled && (dto.enforced ?? current.ssoEnforced),
        allowedLoginMethods: [...methods].length ? [...methods] : ['password'],
      },
      'SSO',
    );
    return { settings: view, discovery };
  }

  /** Re-runs discovery against the stored issuer (the "Test connection" button). */
  async testSso(organizationId: string) {
    const current = await this.row(organizationId);
    if (!current.ssoIssuer) {
      throw new BadRequestException({ message: 'SSO is not configured', code: 'SSO_NOT_CONFIGURED' });
    }
    return discoverOidc(current.ssoIssuer);
  }

  async removeSso(organizationId: string) {
    const current = await this.row(organizationId);
    const methods = current.allowedLoginMethods.filter((m) => m !== 'sso');
    return this.write(
      organizationId,
      {
        ssoEnabled: false,
        ssoEnforced: false,
        ssoProtocol: null,
        ssoIssuer: null,
        ssoClientId: null,
        ssoClientSecretEnc: null,
        ssoMetadataUrl: null,
        ssoAutoProvision: false,
        allowedLoginMethods: methods.length ? methods : ['password'],
      },
      'SSO',
    );
  }

  /**
   * For invitation / join flows (Users module): throws 400 EMAIL_DOMAIN_NOT_ALLOWED unless the email's
   * domain is allowed by the organization (no restriction configured = any domain).
   */
  async assertEmailDomainAllowed(organizationId: string, email: string): Promise<void> {
    const { allowedDomains } = await this.row(organizationId);
    if (allowedDomains.length === 0) return;
    const domain = email.trim().toLowerCase().split('@')[1] ?? '';
    if (!allowedDomains.includes(domain)) {
      throw new BadRequestException({
        message: `Only ${allowedDomains.map((d) => `@${d}`).join(', ')} email addresses can join this organization`,
        code: 'EMAIL_DOMAIN_NOT_ALLOWED',
      });
    }
  }

  private async write(organizationId: string, patch: Prisma.SecuritySettingsUncheckedUpdateInput, section: string) {
    const before = await this.row(organizationId);
    const after = (await this.prisma.securitySettings.upsert({
      where: { organizationId },
      create: { ...(patch as Prisma.SecuritySettingsUncheckedCreateInput), organizationId },
      update: patch,
    })) as SecuritySettings;
    await this.accessPolicy.invalidate(organizationId);
    await this.audit.updated(MODULE, 'SecuritySettings', auditable(before), auditable(after), organizationId);
    this.events.publish('security.settings_updated', organizationId, { section }, { target: { type: 'security_settings', id: organizationId } });
    return toSecurityView(after);
  }
}

/** The caller's IP as seen by the API (after TRUST_PROXY handling). */
export function requesterIp(): string | null {
  const ip = RequestContext.get()?.ip;
  return ip ? normalizeIp(ip) : null;
}

export function assertNotSelfBlock(cidr: string) {
  const ip = requesterIp();
  if (ip && ipMatches(ip, [cidr])) {
    throw new ConflictException({
      message: `Blocking ${cidr} would block your own IP address (${ip})`,
      code: 'IP_BLOCK_WOULD_LOCK_OUT',
      details: { currentIp: ip },
    });
  }
}
