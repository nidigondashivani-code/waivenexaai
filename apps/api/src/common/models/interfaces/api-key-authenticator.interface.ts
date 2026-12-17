import type { Request, Response } from 'express';

/** The principal behind an API key / personal access token, attached to `req.apiKey`. */
export interface AuthenticatedApiKey {
  id: string;
  organizationId: string;
  kind: 'ORGANIZATION' | 'PERSONAL';
  /** Owner of a personal access token */
  userId: string | null;
  name: string;
  scopes: string[];
}

/**
 * DI token + contract for API key authentication. Common's JwtAuthGuard depends on this abstraction;
 * the Foundation's ApiKeyAuthService implements it (bound in FoundationCoreModule), so common/ never
 * imports from foundation/.
 */
export abstract class ApiKeyAuthenticator {
  abstract authenticate(raw: string, req: Request, res: Response): Promise<AuthenticatedApiKey>;
}

/** `x-api-key: wnk_…` or `Authorization: Bearer wnk_…` */
export function extractApiKey(req: Request): string | null {
  const header = req.headers['x-api-key'];
  if (typeof header === 'string' && header.trim()) return header.trim();
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer wnk_')) return auth.slice(7).trim();
  return null;
}
