import { Injectable, Logger } from '@nestjs/common';
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { AppConfigService } from '../../config/app-config.service.js';

const VERSION = 'v1';

function decodeKey(raw: string): Buffer {
  for (const enc of ['base64url', 'base64', 'hex'] as const) {
    const buf = Buffer.from(raw, enc);
    if (buf.length === 32) return buf;
  }
  throw new Error('DATA_ENCRYPTION_KEY must decode (base64, base64url or hex) to exactly 32 bytes');
}

/**
 * AES-256-GCM envelope for secrets that must be read back (webhook signing secrets, integration
 * tokens, TOTP seeds, SSO client secrets). Format: `v1.<iv>.<tag>.<ciphertext>` (base64url).
 * Values that only need comparing (API keys, passwords) are hashed instead, never encrypted.
 */
@Injectable()
export class EncryptionService {
  private readonly logger = new Logger(EncryptionService.name);
  private readonly key: Buffer;

  constructor(config: AppConfigService) {
    const explicit = config.get('DATA_ENCRYPTION_KEY');
    if (explicit) {
      this.key = decodeKey(explicit);
    } else {
      if (config.isProduction) throw new Error('DATA_ENCRYPTION_KEY is required in production');
      this.logger.warn('DATA_ENCRYPTION_KEY not set: deriving one from TOKEN_HASH_SECRET (development only)');
      this.key = Buffer.from(hkdfSync('sha256', config.get('TOKEN_HASH_SECRET'), 'wavenexa', 'data-encryption', 32));
    }
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return [VERSION, iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), ct.toString('base64url')].join('.');
  }

  decrypt(envelope: string): string {
    const [version, iv, tag, ct] = envelope.split('.');
    if (version !== VERSION || !iv || !tag || ct === undefined) throw new Error('Unsupported ciphertext format');
    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(ct, 'base64url')), decipher.final()]).toString('utf8');
  }

  encryptJson(value: unknown): string {
    return this.encrypt(JSON.stringify(value));
  }

  decryptJson<T>(envelope: string): T {
    return JSON.parse(this.decrypt(envelope)) as T;
  }
}
