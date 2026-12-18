import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { DomainEventsService } from '#common/services/events/domain-events.service.js';
import type { ResolvedMembership } from '#common/controllers/http/express-augment.js';
import { paginated } from '#common/controllers/http/pagination.js';
import { generateOpaqueToken, sha256 } from '#common/services/security/crypto.js';
import { AppConfigService } from '#config/app-config.service.js';
import type { OAuthApp } from '#prisma/generated/prisma/client.js';
import { AuditService } from '#modules/foundation/audit/services/audit.service.js';
import { ApiKeyScopesService } from '../apikeys/services/api-key-scopes.service.js';
import { DeveloperRepository } from '../models/repositories/developer.repository.js';
import type { CreateOAuthAppDto, ListApiLogsQueryDto, UpdateOAuthAppDto } from '../models/dto/developer.dto.js';

const MODULE = 'developer';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function toOAuthAppView(a: OAuthApp) {
  return {
    id: a.id,
    name: a.name,
    description: a.description ?? null,
    homepageUrl: a.homepageUrl ?? null,
    clientId: a.clientId,
    redirectUris: a.redirectUris,
    scopes: a.scopes,
    revokedAt: a.revokedAt,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  };
}
export type OAuthAppView = ReturnType<typeof toOAuthAppView>;

/** `fingerprint` (8 hex chars of the secret's hash) makes secret rotations visible in the audit diff. */
const auditShape = (a: OAuthApp) => ({ ...toOAuthAppView(a), fingerprint: a.clientSecretHash.slice(0, 8) });

function generateClientSecret() {
  const secret = `wncs_${generateOpaqueToken(32)}`;
  return { secret, hash: sha256(secret) };
}

/**
 * Redirect URIs must be exact, absolute https URLs without fragments or wildcards; plain http is
 * accepted only for loopback hosts (native / local development apps, RFC 8252).
 */
export function validateRedirectUri(raw: string): string {
  const bad = (message: string) => new BadRequestException({ message, code: 'REDIRECT_URI_INVALID', details: { field: 'redirectUris', uri: raw } });
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw bad(`"${raw}" is not an absolute URL`);
  }
  if (raw.includes('*')) throw bad('Wildcards are not allowed in redirect URIs');
  if (url.hash) throw bad('Redirect URIs cannot contain a #fragment');
  if (url.username || url.password) throw bad('Redirect URIs cannot contain credentials');
  if (url.protocol === 'http:' && !LOOPBACK_HOSTS.has(url.hostname)) throw bad('Use https:// (plain http is only allowed for localhost)');
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw bad('Redirect URIs must use https://');
  return url.toString();
}

function validateHomepage(raw: string | null | undefined): string | null | undefined {
  if (raw === undefined || raw === null || raw === '') return raw === '' ? null : raw;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error();
    return url.toString();
  } catch {
    throw new BadRequestException({ message: 'Enter a full homepage URL starting with https://', code: 'HOMEPAGE_URL_INVALID', details: { field: 'homepageUrl' } });
  }
}

/**
 * Developer portal: overview (base URL, docs, counters), OAuth app registrations (client secret
 * hashed, shown once, rotatable) and the organization's API request log.
 */
@Injectable()
export class DeveloperService {
  constructor(
    private readonly repo: DeveloperRepository,
    private readonly scopeRules: ApiKeyScopesService,
    private readonly config: AppConfigService,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
  ) {}

  async overview(organizationId: string, userId: string | null) {
    const apiBaseUrl = this.config.apiPublicUrl;
    const origin = apiBaseUrl.replace(/\/api\/v\d+$/, '');
    return {
      organizationId,
      apiBaseUrl,
      organizationBaseUrl: `${apiBaseUrl}/organizations/${organizationId}`,
      docsUrl: `${origin}/docs`,
      openApiUrl: `${origin}/docs/json`,
      authentication: {
        apiKeyHeader: 'x-api-key',
        bearer: 'Authorization: Bearer <access token or wnk_ key>',
        organizationHeader: 'x-organization-id',
      },
      counts: await this.repo.counts(organizationId, userId),
    };
  }

  async logs(organizationId: string, q: ListApiLogsQueryDto) {
    const [rows, total] = await this.repo.logPage(organizationId, q);
    return paginated(
      rows.map((r) => ({
        id: r.id,
        method: r.method,
        path: r.path,
        statusCode: r.statusCode,
        durationMs: r.durationMs,
        ip: r.ip,
        userAgent: r.userAgent,
        requestId: r.requestId,
        apiKey: r.apiKey ? { id: r.apiKey.id, name: r.apiKey.name, prefix: r.apiKey.prefix, kind: r.apiKey.kind } : null,
        createdAt: r.createdAt,
      })),
      total,
      q,
    );
  }

  // ── OAuth apps ──────────────────────────────────────────────────────────────

  async listOAuthApps(organizationId: string) {
    return (await this.repo.oauthApps(organizationId)).map(toOAuthAppView);
  }

  async getOAuthApp(organizationId: string, id: string) {
    return toOAuthAppView(await this.requireApp(organizationId, id));
  }

  async createOAuthApp(organizationId: string, membership: ResolvedMembership, dto: CreateOAuthAppDto): Promise<{ app: OAuthAppView; clientSecret: string }> {
    await this.scopeRules.assertGrantable(membership, dto.scopes);
    const redirectUris = [...new Set(dto.redirectUris.map(validateRedirectUri))];
    const { secret, hash } = generateClientSecret();
    const row = await this.repo.createOAuthApp({
      organizationId,
      name: dto.name,
      description: dto.description ?? null,
      homepageUrl: validateHomepage(dto.homepageUrl) ?? null,
      clientId: `wnc_${randomBytes(16).toString('hex')}`,
      clientSecretHash: hash,
      redirectUris,
      scopes: dto.scopes,
      createdById: membership.userId,
    });
    await this.audit.created(MODULE, 'OAuthApp', auditShape(row), organizationId);
    this.events.publish('oauth_app.created', organizationId, { id: row.id, name: row.name, clientId: row.clientId }, { target: { type: 'oauth_app', id: row.id } });
    return { app: toOAuthAppView(row), clientSecret: secret };
  }

  async updateOAuthApp(organizationId: string, membership: ResolvedMembership, id: string, dto: UpdateOAuthAppDto): Promise<OAuthAppView> {
    const before = await this.requireApp(organizationId, id);
    if (dto.scopes) await this.scopeRules.assertGrantable(membership, dto.scopes.filter((s) => !before.scopes.includes(s)));
    const homepageUrl = validateHomepage(dto.homepageUrl);
    const after = await this.repo.updateOAuthApp(id, {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
      ...(homepageUrl !== undefined ? { homepageUrl } : {}),
      ...(dto.redirectUris !== undefined ? { redirectUris: [...new Set(dto.redirectUris.map(validateRedirectUri))] } : {}),
      ...(dto.scopes !== undefined ? { scopes: dto.scopes } : {}),
    });
    await this.audit.updated(MODULE, 'OAuthApp', auditShape(before), auditShape(after), organizationId);
    this.events.publish('oauth_app.updated', organizationId, { id, name: after.name }, { target: { type: 'oauth_app', id } });
    return toOAuthAppView(after);
  }

  async rotateOAuthSecret(organizationId: string, id: string): Promise<{ app: OAuthAppView; clientSecret: string }> {
    const before = await this.requireApp(organizationId, id);
    const { secret, hash } = generateClientSecret();
    const after = await this.repo.updateOAuthApp(id, { clientSecretHash: hash });
    await this.audit.updated(MODULE, 'OAuthApp', auditShape(before), auditShape(after), organizationId);
    this.events.publish('oauth_app.secret_rotated', organizationId, { id, name: after.name }, { target: { type: 'oauth_app', id } });
    return { app: toOAuthAppView(after), clientSecret: secret };
  }

  async deleteOAuthApp(organizationId: string, id: string) {
    const app = await this.requireApp(organizationId, id);
    await this.repo.deleteOAuthApp(id);
    await this.audit.deleted(MODULE, 'OAuthApp', auditShape(app), organizationId);
    this.events.publish('oauth_app.deleted', organizationId, { id, name: app.name }, { target: { type: 'oauth_app', id } });
    return { success: true };
  }

  private async requireApp(organizationId: string, id: string): Promise<OAuthApp> {
    const app = await this.repo.findOAuthApp(organizationId, id);
    if (!app) throw new NotFoundException({ message: 'OAuth app not found', code: 'OAUTH_APP_NOT_FOUND' });
    return app;
  }
}
