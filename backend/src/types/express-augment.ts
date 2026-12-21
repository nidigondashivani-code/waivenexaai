import type { Role } from '#app/constants/rbac.js';
import type { SectorScope } from '#app/utils/sector-scope.js';
import type { AuthenticatedApiKey } from '#app/interfaces/common/api-key-authenticator.interface.js';

export interface ResolvedMembership {
  /** Membership id; null for organization API keys (no human seat). */
  id: string | null;
  userId: string | null;
  organizationId: string;
  /** Base system role (API keys use MEMBER as their neutral role and authorize by scopes). */
  role: Role;
  /** Effective permission keys for this request. */
  permissions: ReadonlySet<string>;
  /** Departments whose agents, voices, knowledge and calls the caller may work with. */
  sector: SectorScope;
  principal: 'user' | 'api_key';
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Correlation id set by RequestIdMiddleware. */
      id?: string;
      /** Query validated by `validateQuery`. */
      validatedQuery?: object;
      /** Membership resolved by `requireRoles` / `requirePermissions`. */
      membership?: ResolvedMembership;
      /** Set when the request authenticated with an API key instead of a session. */
      apiKey?: AuthenticatedApiKey;
    }
  }
}

export {};
