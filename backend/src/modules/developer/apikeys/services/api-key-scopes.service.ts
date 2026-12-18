import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import type { ResolvedMembership } from '#common/controllers/http/express-augment.js';
import { PERMISSION_CATALOG } from '#common/services/rbac/rbac.js';
import { ApiKeysRepository } from '../models/repositories/apikeys.repository.js';
import { groupScopes, type ScopeGroup, type ScopeOption } from './utils/scopes.js';

/** Which scopes exist in an organization and which of them a caller may put on a key. */
@Injectable()
export class ApiKeyScopesService {
  constructor(private readonly repo: ApiKeysRepository) {}

  /** System permissions plus the organization's custom permissions, in catalog order. */
  async permissionOptions(organizationId: string): Promise<ScopeOption[]> {
    const custom = await this.repo.customPermissions(organizationId);
    return [
      ...PERMISSION_CATALOG.map((p) => ({ key: p.key, name: p.name, description: p.description, module: p.module, custom: false })),
      ...custom.map((p) => ({ key: p.key, name: p.name, description: p.description ?? null, module: p.module, custom: true })),
    ];
  }

  /** Scopes the caller may put on a key: permissions that exist AND that the caller holds. */
  async grantableScopes(membership: ResolvedMembership): Promise<ScopeGroup[]> {
    const options = await this.permissionOptions(membership.organizationId);
    return groupScopes(options.filter((o) => membership.permissions.has(o.key)));
  }

  /**
   * Rejects unknown scopes (400 SCOPE_UNKNOWN) and scopes the caller does not hold itself
   * (403 SCOPE_NOT_GRANTABLE): a key can never be more powerful than the person who made it.
   */
  async assertGrantable(membership: ResolvedMembership, scopes: string[]): Promise<void> {
    if (scopes.length === 0) return;
    const known = new Set((await this.permissionOptions(membership.organizationId)).map((o) => o.key));
    const unknown = scopes.filter((s) => !known.has(s));
    if (unknown.length) {
      throw new BadRequestException({ message: `Unknown scope: ${unknown.join(', ')}`, code: 'SCOPE_UNKNOWN', details: { field: 'scopes', scopes: unknown } });
    }
    const missing = scopes.filter((s) => !membership.permissions.has(s));
    if (missing.length) {
      throw new ForbiddenException({
        message: `You can't grant permissions you don't have: ${missing.join(', ')}`,
        code: 'SCOPE_NOT_GRANTABLE',
        details: { field: 'scopes', scopes: missing },
      });
    }
  }
}
