import { BadRequestException } from '#app/utils/http-exceptions.js';

export interface OidcDiscovery {
  issuer: string;
  discoveryUrl: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  userinfoEndpoint: string | null;
  jwksUri: string | null;
  scopesSupported: string[];
}

const stripSlash = (u: string) => u.replace(/\/+$/, '');

function fail(message: string): never {
  throw new BadRequestException({ message, code: 'SSO_DISCOVERY_FAILED' });
}

/**
 * Fetches and validates `<issuer>/.well-known/openid-configuration` (OpenID Connect Discovery 1.0):
 * the document must be JSON, name the same issuer, and expose https authorization and token endpoints.
 */
export async function discoverOidc(issuerUrl: string, timeoutMs = 8000): Promise<OidcDiscovery> {
  let issuer: URL;
  try {
    issuer = new URL(issuerUrl);
  } catch {
    fail('The issuer is not a valid URL');
  }
  if (issuer.protocol !== 'https:') fail('The issuer must use https');
  if (issuer.username || issuer.password) fail('The issuer URL must not contain credentials');

  const discoveryUrl = `${stripSlash(issuer.toString())}/.well-known/openid-configuration`;
  let res: Response;
  try {
    res = await fetch(discoveryUrl, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    fail(`Could not reach ${discoveryUrl}: ${(err as Error).name === 'TimeoutError' ? 'timed out' : (err as Error).message}`);
  }
  if (!res.ok) fail(`${discoveryUrl} answered HTTP ${res.status}`);
  let doc: Record<string, unknown>;
  try {
    doc = (await res.json()) as Record<string, unknown>;
  } catch {
    fail(`${discoveryUrl} did not return JSON`);
  }
  const str = (k: string) => (typeof doc[k] === 'string' ? (doc[k] as string) : null);
  const docIssuer = str('issuer');
  if (!docIssuer || stripSlash(docIssuer) !== stripSlash(issuerUrl)) {
    fail(`The discovery document names a different issuer (${docIssuer ?? 'none'})`);
  }
  const authorizationEndpoint = str('authorization_endpoint');
  const tokenEndpoint = str('token_endpoint');
  if (!authorizationEndpoint?.startsWith('https://') || !tokenEndpoint?.startsWith('https://')) {
    fail('The discovery document must list https authorization_endpoint and token_endpoint');
  }
  return {
    issuer: docIssuer,
    discoveryUrl,
    authorizationEndpoint,
    tokenEndpoint,
    userinfoEndpoint: str('userinfo_endpoint'),
    jwksUri: str('jwks_uri'),
    scopesSupported: Array.isArray(doc.scopes_supported) ? (doc.scopes_supported as unknown[]).filter((s): s is string => typeof s === 'string') : [],
  };
}
