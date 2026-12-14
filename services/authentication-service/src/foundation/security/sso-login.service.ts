import { Injectable, Logger } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CacheService } from '../../common/cache/cache.service.js';
import { DomainEventsService } from '../../common/events/domain-events.service.js';
import { EncryptionService } from '../../common/security/encryption.service.js';
import type { RequestMeta } from '../../common/http/request-meta.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { AuthService } from '../../auth/auth.service.js';
import type { IssuedAuth } from '../../auth/auth.types.js';
import type { MfaChallenge } from '../../auth/mfa/mfa.service.js';
import { discoverOidc, type OidcDiscovery } from './oidc-discovery.js';

/** A failed SSO sign-in; `code` is passed to the frontend callback page. */
export class SsoLoginError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

interface PendingSsoLogin {
  organizationId: string;
  nonce: string;
  codeVerifier: string;
}

interface IdTokenClaims {
  iss?: string;
  aud?: string | string[];
  azp?: string;
  exp?: number;
  nonce?: string;
  sub?: string;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
  given_name?: string;
  family_name?: string;
  picture?: string;
}

const STATE_TTL_SECONDS = 600;
const stateKey = (state: string) => `sso:state:${createHash('sha256').update(state).digest('hex')}`;
const b64url = (buf: Buffer) => buf.toString('base64url');

/**
 * OpenID Connect sign-in for an organization's own identity provider (authorization code flow with
 * PKCE, `state` and `nonce`). The ID token comes straight from the provider's token endpoint over TLS,
 * so per OIDC Core §3.1.3.7 the TLS-authenticated channel stands in for its signature; issuer, audience,
 * expiry and nonce are still checked.
 *
 * Who may sign in: an organization's IdP only vouches for its own people. An existing account signs in
 * only if its sole active membership is in this organization (otherwise an admin's IdP could open an
 * account that also reaches other organizations). New people are created only with auto-provisioning on,
 * and only for the organization's allowed email domains when it has any. Accounts with 2FA still get
 * the second-factor step.
 */
@Injectable()
export class SsoLoginService {
  private readonly logger = new Logger(SsoLoginService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly encryption: EncryptionService,
    private readonly events: DomainEventsService,
    private readonly config: AppConfigService,
    private readonly auth: AuthService,
  ) {}

  get redirectUri(): string {
    return `${this.config.apiPublicUrl}/sso/callback`;
  }

  /** Path the state cookie is scoped to (the API's `/sso` routes). */
  get cookiePath(): string {
    return `${new URL(this.config.apiPublicUrl).pathname.replace(/\/+$/, '')}/sso`;
  }

  private async loadConfig(organizationId: string) {
    const s = await this.prisma.securitySettings.findUnique({ where: { organizationId } });
    if (!s || !s.ssoEnabled || s.ssoProtocol !== 'oidc' || !s.ssoIssuer || !s.ssoClientId || !s.ssoClientSecretEnc) {
      throw new SsoLoginError('SSO_NOT_AVAILABLE');
    }
    return { settings: s, issuer: s.ssoIssuer, clientId: s.ssoClientId, clientSecret: this.encryption.decrypt(s.ssoClientSecretEnc) };
  }

  private async discover(issuer: string): Promise<OidcDiscovery> {
    try {
      return await discoverOidc(issuer);
    } catch {
      throw new SsoLoginError('SSO_PROVIDER_UNREACHABLE');
    }
  }

  /** Builds the identity provider URL to send the browser to, and the state to bind to it. */
  async start(slug: string): Promise<{ url: string; state: string }> {
    const org = await this.prisma.organization.findUnique({ where: { slug: slug.toLowerCase() }, select: { id: true } });
    if (!org) throw new SsoLoginError('SSO_NOT_AVAILABLE');
    const { issuer, clientId } = await this.loadConfig(org.id);
    const discovery = await this.discover(issuer);

    const state = b64url(randomBytes(24));
    const nonce = b64url(randomBytes(24));
    const codeVerifier = b64url(randomBytes(48));
    const pending: PendingSsoLogin = { organizationId: org.id, nonce, codeVerifier };
    await this.cache.set(stateKey(state), pending, STATE_TTL_SECONDS);

    const url = new URL(discovery.authorizationEndpoint);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', this.redirectUri);
    url.searchParams.set('scope', 'openid email profile');
    url.searchParams.set('state', state);
    url.searchParams.set('nonce', nonce);
    url.searchParams.set('code_challenge', b64url(createHash('sha256').update(codeVerifier).digest()));
    url.searchParams.set('code_challenge_method', 'S256');
    return { url: url.toString(), state };
  }

  /** Completes the code flow and signs the person in (or returns their 2FA step). */
  async complete(state: string, code: string, meta: RequestMeta): Promise<IssuedAuth | MfaChallenge> {
    const key = stateKey(state);
    const pending = await this.cache.get<PendingSsoLogin>(key);
    await this.cache.del(key); // single use
    if (!pending) throw new SsoLoginError('SSO_STATE_INVALID');

    const { settings, issuer, clientId, clientSecret } = await this.loadConfig(pending.organizationId);
    const discovery = await this.discover(issuer);
    const claims = await this.exchange(discovery, clientId, clientSecret, code, pending.codeVerifier);

    if (claims.iss !== discovery.issuer) throw new SsoLoginError('SSO_TOKEN_INVALID');
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!aud.includes(clientId) || (aud.length > 1 && claims.azp !== clientId)) throw new SsoLoginError('SSO_TOKEN_INVALID');
    if (typeof claims.exp !== 'number' || claims.exp * 1000 < Date.now() - 60_000) throw new SsoLoginError('SSO_TOKEN_INVALID');
    if (claims.nonce !== pending.nonce) throw new SsoLoginError('SSO_TOKEN_INVALID');

    const email = claims.email?.trim().toLowerCase();
    if (!email) throw new SsoLoginError('SSO_EMAIL_REQUIRED');
    if (claims.email_verified === false || claims.email_verified === 'false') throw new SsoLoginError('SSO_EMAIL_UNVERIFIED');
    const domain = email.split('@')[1] ?? '';
    if (settings.allowedDomains.length && !settings.allowedDomains.includes(domain)) {
      this.failed(email, 'email domain not allowed for SSO');
      throw new SsoLoginError('EMAIL_DOMAIN_NOT_ALLOWED');
    }

    const organizationId = pending.organizationId;
    let user = await this.prisma.user.findUnique({
      where: { email },
      include: { memberships: { where: { status: 'ACTIVE' }, select: { organizationId: true } } },
    });

    if (user) {
      const orgIds = user.memberships.map((m) => m.organizationId);
      if (!orgIds.includes(organizationId)) {
        this.failed(email, 'not a member of the SSO organization');
        throw new SsoLoginError('SSO_NOT_A_MEMBER');
      }
      if (orgIds.some((id) => id !== organizationId)) {
        this.failed(email, 'account belongs to other organizations');
        throw new SsoLoginError('SSO_ACCOUNT_SHARED');
      }
      if (!user.emailVerifiedAt) {
        await this.prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
      }
    } else {
      if (!settings.ssoAutoProvision) throw new SsoLoginError('SSO_NOT_A_MEMBER');
      const name = claims.name?.trim() || [claims.given_name, claims.family_name].filter(Boolean).join(' ').trim() || email.split('@')[0]!;
      const created = await this.prisma.user.create({
        data: {
          email,
          name,
          firstName: claims.given_name ?? null,
          lastName: claims.family_name ?? null,
          avatarUrl: typeof claims.picture === 'string' && claims.picture.startsWith('https://') ? claims.picture : null,
          emailVerifiedAt: new Date(),
        },
      });
      await this.prisma.membership.create({
        data: { userId: created.id, organizationId, role: 'MEMBER', status: 'ACTIVE', joinedAt: new Date() },
      });
      this.events.publish('user.created', organizationId, { email, name, source: 'sso' }, {
        actor: { type: 'system', id: null, label: 'Single sign-on' },
      });
      user = { ...created, memberships: [{ organizationId }] };
    }

    if (user.mfaEnabledAt) return this.auth.challenge(user, true, 'SSO');
    return this.auth.startSession(user, meta, true, 'SSO');
  }

  private failed(email: string, reason: string): void {
    this.events.publish('auth.login_failed', null, { email, reason, method: 'SSO' }, { actor: { type: 'system', id: null, label: email } });
  }

  private async exchange(discovery: OidcDiscovery, clientId: string, clientSecret: string, code: string, codeVerifier: string): Promise<IdTokenClaims> {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.redirectUri,
      code_verifier: codeVerifier,
    });
    const basic = Buffer.from(`${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret)}`).toString('base64');
    let json: { id_token?: unknown; error?: unknown };
    try {
      const res = await fetch(discovery.tokenEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', Authorization: `Basic ${basic}` },
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      json = (await res.json()) as typeof json;
      if (!res.ok) {
        this.logger.warn(`SSO token exchange failed (${res.status}): ${String(json.error ?? 'unknown')}`);
        throw new SsoLoginError('SSO_CODE_REJECTED');
      }
    } catch (err) {
      if (err instanceof SsoLoginError) throw err;
      throw new SsoLoginError('SSO_PROVIDER_UNREACHABLE');
    }
    if (typeof json.id_token !== 'string') throw new SsoLoginError('SSO_TOKEN_INVALID');
    const parts = json.id_token.split('.');
    if (parts.length !== 3) throw new SsoLoginError('SSO_TOKEN_INVALID');
    try {
      return JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf8')) as IdTokenClaims;
    } catch {
      throw new SsoLoginError('SSO_TOKEN_INVALID');
    }
  }
}
