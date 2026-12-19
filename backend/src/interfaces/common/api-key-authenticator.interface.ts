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
 * Contract for API key authentication. The authenticate middleware depends on this abstraction;
 * ApiKeyAuthService implements it (see container/services.ts).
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
