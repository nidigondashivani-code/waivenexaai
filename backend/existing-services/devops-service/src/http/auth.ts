import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { Config, Role } from '../config.ts';
import { ConfigError } from '../config.ts';
import { forbidden, unauthorized } from './errors.ts';

/**
 * Two ways in, both stateless:
 *  - Operator tokens (CI, scripts, on-call): DEVOPS_API_TOKENS lists `role:sha256hex` or `role:label:sha256hex`.
 *    Only hashes are configured; the plaintext token is never stored. Generate one with
 *    `node -e "const t=require('crypto').randomBytes(32).toString('base64url');console.log(t, require('crypto').createHash('sha256').update(t).digest('hex'))"`.
 *  - Access tokens issued by the WaiveNexa API (HS256, same secret as JWT_ACCESS_SECRET). The token carries
 *    only sub/sid/email, so the role comes from the DEVOPS_*_EMAILS allowlists; an unlisted user is refused.
 */

export interface Principal {
  kind: 'anonymous' | 'token' | 'user';
  /** Stable identity for audit logs: `token:<label>` or `user:<email>`. Never contains a secret. */
  actor: string;
  role: Role | null;
}

export const ANONYMOUS: Principal = { kind: 'anonymous', actor: 'anonymous', role: null };

const ROLE_RANK: Record<Role, number> = { viewer: 1, operator: 2, admin: 3 };
const ROLES = new Set<string>(['viewer', 'operator', 'admin']);
const CLOCK_SKEW_SECONDS = 30;

export interface TokenEntry {
  role: Role;
  label: string;
  hash: Buffer;
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function parseApiTokens(spec: string): TokenEntry[] {
  const entries: TokenEntry[] = [];
  for (const raw of spec.split(',').map((s) => s.trim()).filter(Boolean)) {
    const parts = raw.split(':');
    const role = parts[0] ?? '';
    const hash = parts[parts.length - 1] ?? '';
    const label = parts.length === 3 ? (parts[1] ?? '') : hash.slice(0, 8);
    if (parts.length < 2 || parts.length > 3 || !ROLES.has(role)) {
      throw new ConfigError('DEVOPS_API_TOKENS entries must be role:sha256hex or role:label:sha256hex (role = viewer|operator|admin)');
    }
    if (!/^[0-9a-f]{64}$/i.test(hash)) throw new ConfigError('DEVOPS_API_TOKENS hashes must be 64 hex characters (sha256)');
    if (!/^[A-Za-z0-9_.-]{1,64}$/.test(label)) throw new ConfigError('DEVOPS_API_TOKENS labels may contain letters, digits, _ . - only');
    entries.push({ role: role as Role, label, hash: Buffer.from(hash.toLowerCase(), 'hex') });
  }
  return entries;
}

export function hasRole(principal: Principal, required: Role): boolean {
  return principal.role !== null && ROLE_RANK[principal.role] >= ROLE_RANK[required];
}

export function requireRole(principal: Principal, required: Role): void {
  if (principal.kind === 'anonymous') throw unauthorized();
  if (!hasRole(principal, required)) throw forbidden(`This operation requires the ${required} role`);
}

function base64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export interface JwtOptions {
  secret: string;
  issuer: string;
  audience: string;
  now?: number;
}

/** Verifies an HS256 JWT and returns its payload, or null for any defect (bad signature, algorithm, expiry, issuer, audience). */
export function verifyJwt(token: string, options: JwtOptions): Record<string, unknown> | null {
  if (!options.secret) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, signaturePart] = parts as [string, string, string];
  const header = base64UrlJson(headerPart);
  if (!header || header.alg !== 'HS256') return null;

  const expected = createHmac('sha256', options.secret).update(`${headerPart}.${payloadPart}`).digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(signaturePart, 'base64url');
  } catch {
    return null;
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  const payload = base64UrlJson(payloadPart);
  if (!payload) return null;
  const now = Math.floor((options.now ?? Date.now()) / 1000);
  if (typeof payload.exp !== 'number' || payload.exp + CLOCK_SKEW_SECONDS < now) return null;
  if (typeof payload.nbf === 'number' && payload.nbf - CLOCK_SKEW_SECONDS > now) return null;
  if (payload.iss !== options.issuer) return null;
  const aud = payload.aud;
  const audiences = Array.isArray(aud) ? aud : [aud];
  if (!audiences.includes(options.audience)) return null;
  return payload;
}

export class Authenticator {
  private readonly tokens: TokenEntry[];
  private readonly config: Config['auth'];

  constructor(config: Config['auth']) {
    this.config = config;
    this.tokens = parseApiTokens(config.apiTokens);
  }

  get enabled(): boolean {
    return this.tokens.length > 0 || Boolean(this.config.jwtSecret);
  }

  /** Resolves the Authorization header. Missing header → anonymous; a present but invalid credential → 401. */
  authenticate(authorization: string | undefined): Principal {
    if (!authorization) return ANONYMOUS;
    const match = /^Bearer\s+(\S+)$/i.exec(authorization.trim());
    if (!match) throw unauthorized('Use an Authorization: Bearer <token> header');
    const token = match[1] as string;

    if (token.split('.').length === 3 && this.config.jwtSecret) {
      const payload = verifyJwt(token, { secret: this.config.jwtSecret, issuer: this.config.jwtIssuer, audience: this.config.jwtAudience });
      if (!payload) throw unauthorized('Invalid or expired access token');
      const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : '';
      const role = this.roleForEmail(email);
      if (!role) throw forbidden('This account has no DevOps access');
      return { kind: 'user', actor: `user:${email}`, role };
    }

    const digest = createHash('sha256').update(token).digest();
    let found: TokenEntry | undefined;
    // Compare against every entry (no early exit) so timing does not reveal which entry matched.
    for (const entry of this.tokens) {
      if (timingSafeEqual(entry.hash, digest) && !found) found = entry;
    }
    if (!found) throw unauthorized('Invalid token');
    return { kind: 'token', actor: `token:${found.label}`, role: found.role };
  }

  private roleForEmail(email: string): Role | null {
    if (!email) return null;
    if (this.config.adminEmails.includes(email)) return 'admin';
    if (this.config.operatorEmails.includes(email)) return 'operator';
    if (this.config.viewerEmails.includes(email)) return 'viewer';
    return null;
  }
}
