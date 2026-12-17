import { generateOpaqueToken, sha256 } from '#common/services/security/crypto.js';

/** API keys look like `wnk_<43 url-safe chars>` (256 bits of entropy). */
export const API_KEY_PREFIX = 'wnk_';
const SHAPE = /^wnk_[A-Za-z0-9_-]{43}$/;

export function generateApiKey(): { key: string; prefix: string; hash: string } {
  const key = `${API_KEY_PREFIX}${generateOpaqueToken(32)}`;
  return { key, prefix: key.slice(0, 12), hash: sha256(key) };
}

export const looksLikeApiKey = (value: string) => SHAPE.test(value);
export const hashApiKey = (key: string) => sha256(key);
