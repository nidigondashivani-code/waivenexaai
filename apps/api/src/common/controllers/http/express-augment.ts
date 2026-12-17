import type { Role } from '#common/services/rbac/rbac.js';
import type { AuthenticatedApiKey } from '#common/models/interfaces/api-key-authenticator.interface.js';

export interface ResolvedMembership {
  /** Membership id; null for organization API keys (no human seat). */
  id: string | null;
  userId: string | null;
  organizationId: string;
  /** Base system role (API keys: VIEWER, they authorise by scopes only). */
  role: Role;
  /** Effective permission keys for this request. */
  permissions: ReadonlySet<string>;
  principal: 'user' | 'api_key';
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Correlation id set by RequestIdMiddleware. */
      id?: string;
      /** Membership resolved by RolesGuard / PermissionsGuard. */
      membership?: ResolvedMembership;
      /** Set when the request authenticated with an API key instead of a session. */
      apiKey?: AuthenticatedApiKey;
    }
  }
}

export {};
