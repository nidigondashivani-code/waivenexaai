import { ConflictException, NotFoundException } from '#app/utils/http-exceptions.js';
import { DomainEventsService } from '#app/events/domain-events.service.js';
import type { ResolvedMembership } from '#app/types/express-augment.js';
import { paginated } from '#app/dto/common/pagination.js';
import type { ApiKey } from '#app/prisma/generated/prisma/client.js';
import { AuditService } from '#app/services/audit/audit.service.js';
import type { UserSummary } from '#app/models/user-summary.js';
import { ApiKeyAuthService } from './api-key-auth.service.js';
import { generateApiKey } from '#app/utils/api-keys/api-key-format.js';
import { ApiKeysRepository, type ApiKeyKindName } from '#app/repositories/api-keys/apikeys.repository.js';
import type { CreateApiKeyDto, ListApiKeysQueryDto, UpdateApiKeyDto } from '#app/dto/api-keys/api-key.dto.js';
import { ApiKeyScopesService } from './api-key-scopes.service.js';
import { parseExpiry } from '#app/utils/api-keys/scopes.js';
import type { PlanAccessService } from '#app/services/billing/plan-access.service.js';

const MODULE = 'apikeys';
const DAY = 86_400_000;
export const USAGE_DAYS = 30;

export type ApiKeyStatusName = 'ACTIVE' | 'REVOKED' | 'EXPIRED';

export function apiKeyStatus(k: Pick<ApiKey, 'revokedAt' | 'expiresAt'>, now = Date.now()): ApiKeyStatusName {
  if (k.revokedAt) return 'REVOKED';
  if (k.expiresAt && k.expiresAt.getTime() <= now) return 'EXPIRED';
  return 'ACTIVE';
}

export function toApiKeyView(k: ApiKey, createdBy: UserSummary | null = null) {
  return {
    id: k.id,
    kind: k.kind,
    name: k.name,
    description: k.description ?? null,
    prefix: k.prefix,
    scopes: k.scopes,
    status: apiKeyStatus(k),
    expiresAt: k.expiresAt,
    lastUsedAt: k.lastUsedAt,
    lastUsedIp: k.lastUsedIp,
    usageCount: k.usageCount,
    revokedAt: k.revokedAt,
    createdBy,
    createdAt: k.createdAt,
    updatedAt: k.updatedAt,
  };
}
export type ApiKeyView = ReturnType<typeof toApiKeyView>;

/** The raw key is returned exactly once, here. */
export interface ApiKeyWithSecret {
  apiKey: ApiKeyView;
  key: string;
}

/** Audit snapshot: never includes the hash (AuditService also redacts it). */
const auditShape = (k: ApiKey) => ({
  id: k.id,
  kind: k.kind,
  name: k.name,
  description: k.description,
  prefix: k.prefix,
  scopes: k.scopes,
  expiresAt: k.expiresAt,
  revokedAt: k.revokedAt,
  userId: k.userId,
});

interface KeyScope {
  organizationId: string;
  kind: ApiKeyKindName;
  /** Owner of a personal access token (list/manage only their own). */
  userId?: string;
}

/**
 * API keys: organization service keys (managed with `apikey:*`) and personal access tokens
 * (developer module, bound to their user). Keys are hashed at rest, shown once, scoped to a subset
 * of the creator's permissions, and take effect immediately (auth cache invalidated on change).
 */
export class ApiKeysService {
  constructor(
    private readonly repo: ApiKeysRepository,
    private readonly scopeRules: ApiKeyScopesService,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
    private readonly auth: ApiKeyAuthService,
    private readonly planAccess?: PlanAccessService,
  ) {}

  scopes(membership: ResolvedMembership) {
    return this.scopeRules.grantableScopes(membership);
  }

  async list(scope: KeyScope, q: ListApiKeysQueryDto) {
    const [rows, total] = await this.repo.findPage(scope, q);
    const creators = await this.repo.creators(rows);
    return paginated(rows.map((k) => toApiKeyView(k, k.createdById ? (creators.get(k.createdById) ?? null) : null)), total, q);
  }

  async get(scope: KeyScope, id: string): Promise<ApiKeyView> {
    return this.view(await this.require(scope, id));
  }

  async create(scope: KeyScope, membership: ResolvedMembership, dto: CreateApiKeyDto): Promise<ApiKeyWithSecret> {
    await this.planAccess?.assertFeature(scope.organizationId, 'apiAccess');
    await this.scopeRules.assertGrantable(membership, dto.scopes);
    const expiresAt = parseExpiry(dto.expiresAt) ?? null;
    const { key, prefix, hash } = generateApiKey();
    const row = await this.repo.create({
      organizationId: scope.organizationId,
      kind: scope.kind,
      userId: scope.kind === 'PERSONAL' ? (scope.userId ?? null) : null,
      name: dto.name,
      description: dto.description ?? null,
      prefix,
      keyHash: hash,
      scopes: dto.scopes,
      expiresAt,
      createdById: membership.userId,
    });
    await this.audit.created(MODULE, entityType(row), auditShape(row), scope.organizationId);
    this.publish(row, 'created');
    return { apiKey: await this.view(row), key };
  }

  async update(scope: KeyScope, membership: ResolvedMembership, id: string, dto: UpdateApiKeyDto): Promise<ApiKeyView> {
    const before = await this.require(scope, id);
    if (before.revokedAt) throw revoked();
    if (dto.scopes) await this.scopeRules.assertGrantable(membership, dto.scopes.filter((s) => !before.scopes.includes(s)));
    const expiresAt = parseExpiry(dto.expiresAt);
    const after = await this.repo.update(id, {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
      ...(dto.scopes !== undefined ? { scopes: dto.scopes } : {}),
      ...(expiresAt !== undefined ? { expiresAt } : {}),
    });
    await this.auth.invalidate(before.keyHash);
    await this.audit.updated(MODULE, entityType(after), auditShape(before), auditShape(after), scope.organizationId);
    this.publish(after, 'updated');
    return this.view(after);
  }

  /** New secret with the same settings; the old key stops working immediately. */
  async regenerate(scope: KeyScope, membership: ResolvedMembership, id: string): Promise<ApiKeyWithSecret> {
    const before = await this.require(scope, id);
    if (before.revokedAt) throw revoked();
    // Re-issuing a secret is equivalent to minting a key: the caller must still hold its scopes.
    await this.scopeRules.assertGrantable(membership, before.scopes);
    const { key, prefix, hash } = generateApiKey();
    const after = await this.repo.update(id, { prefix, keyHash: hash, lastUsedAt: null, lastUsedIp: null });
    await this.auth.invalidate(before.keyHash);
    await this.audit.updated(MODULE, entityType(after), auditShape(before), auditShape(after), scope.organizationId);
    this.publish(after, 'regenerated');
    return { apiKey: await this.view(after), key };
  }

  async revoke(scope: KeyScope, id: string): Promise<ApiKeyView> {
    const before = await this.require(scope, id);
    if (before.revokedAt) return this.view(before);
    const after = await this.repo.update(id, { revokedAt: new Date() });
    await this.auth.invalidate(before.keyHash);
    await this.audit.updated(MODULE, entityType(after), auditShape(before), auditShape(after), scope.organizationId);
    this.publish(after, 'revoked');
    return this.view(after);
  }

  async remove(scope: KeyScope, id: string) {
    const key = await this.require(scope, id);
    await this.repo.delete(id);
    await this.auth.invalidate(key.keyHash);
    await this.audit.deleted(MODULE, entityType(key), auditShape(key), scope.organizationId);
    this.publish(key, 'deleted');
    return { success: true };
  }

  /** Daily requests / errors for the last 30 days (zero-filled) and the most recent requests. */
  async usage(scope: KeyScope, id: string) {
    const key = await this.require(scope, id);
    const today = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
    const since = new Date(today - (USAGE_DAYS - 1) * DAY);
    const [rows, recent] = await Promise.all([this.repo.dailyUsage(id, since), this.repo.recentRequests(scope.organizationId, id)]);
    const byDay = new Map(rows.map((r) => [r.date.toISOString().slice(0, 10), r]));
    const daily = Array.from({ length: USAGE_DAYS }, (_, i) => {
      const date = new Date(since.getTime() + i * DAY).toISOString().slice(0, 10);
      const r = byDay.get(date);
      return { date, count: r?.count ?? 0, errors: r?.errors ?? 0 };
    });
    const requests = daily.reduce((t, d) => t + d.count, 0);
    const errors = daily.reduce((t, d) => t + d.errors, 0);
    return {
      apiKeyId: key.id,
      totals: { requests, errors, errorRate: requests ? errors / requests : 0, allTime: key.usageCount, lastUsedAt: key.lastUsedAt },
      daily,
      recent: recent.map((r) => ({
        id: r.id,
        method: r.method,
        path: r.path,
        statusCode: r.statusCode,
        durationMs: r.durationMs,
        ip: r.ip,
        userAgent: r.userAgent,
        requestId: r.requestId,
        createdAt: r.createdAt,
      })),
    };
  }

  private async view(k: ApiKey): Promise<ApiKeyView> {
    const creators = await this.repo.creators([k]);
    return toApiKeyView(k, k.createdById ? (creators.get(k.createdById) ?? null) : null);
  }

  private async require(scope: KeyScope, id: string): Promise<ApiKey> {
    const key = await this.repo.findById(scope.organizationId, id, scope.kind);
    if (!key || (scope.kind === 'PERSONAL' && key.userId !== scope.userId)) {
      throw new NotFoundException(
        scope.kind === 'PERSONAL'
          ? { message: 'Access token not found', code: 'TOKEN_NOT_FOUND' }
          : { message: 'API key not found', code: 'API_KEY_NOT_FOUND' },
      );
    }
    return key;
  }

  private publish(k: ApiKey, action: 'created' | 'updated' | 'regenerated' | 'revoked' | 'deleted') {
    const personal = k.kind === 'PERSONAL';
    const type = personal ? `personal_token.${action === 'deleted' ? 'revoked' : action}` : `apikey.${action}`;
    this.events.publish(type, k.organizationId, { id: k.id, name: k.name, prefix: k.prefix }, { target: { type: personal ? 'personal_token' : 'api_key', id: k.id } });
  }
}

const entityType = (k: ApiKey) => (k.kind === 'PERSONAL' ? 'PersonalAccessToken' : 'ApiKey');

function revoked() {
  return new ConflictException({ message: 'This key has been deactivated and can no longer be changed', code: 'API_KEY_REVOKED' });
}
