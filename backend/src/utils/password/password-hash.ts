import bcrypt from 'bcrypt';
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';

/** bcrypt reads at most 72 bytes, so passwords are hashed with SHA-256 first. The tag names that scheme. */
const TAG = 'bcrypt-sha256:';
const DEFAULT_ROUNDS = 12;

const prepare = (password: string) => createHash('sha256').update(password).digest('base64');

/** BCRYPT_ROUNDS (validated at startup, see config/env.validation.ts). */
function configuredRounds(): number {
  const rounds = Number(process.env.BCRYPT_ROUNDS);
  return Number.isInteger(rounds) && rounds >= 4 && rounds <= 16 ? rounds : DEFAULT_ROUNDS;
}

export async function hashPassword(password: string, rounds = configuredRounds()): Promise<string> {
  return TAG + (await bcrypt.hash(prepare(password), rounds));
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (stored.startsWith(TAG)) return bcrypt.compare(prepare(password), stored.slice(TAG.length));
  return verifyScrypt(password, stored);
}

/** True for hashes of the previous scheme or with fewer rounds than configured: replace them at sign-in. */
export function needsRehash(stored: string): boolean {
  return !stored.startsWith(TAG) || bcrypt.getRounds(stored.slice(TAG.length)) < configuredRounds();
}

/** A valid hash of a random password, used to equalise timing when a user does not exist. */
let dummyHash: Promise<string> | null = null;
export function getDummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(16).toString('hex'));
  return dummyHash;
}

/** Accounts created before bcrypt: `scrypt$<N>$<r>$<p>$<saltB64>$<hashB64>`. */
async function verifyScrypt(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  const [scheme, n, r, p, salt, hash] = parts;
  if (parts.length !== 6 || scheme !== 'scrypt' || !salt || !hash) return false;
  const [N, R, P] = [Number(n), Number(r), Number(p)];
  const expected = Buffer.from(hash, 'base64');
  const key = await new Promise<Buffer>((resolve, reject) =>
    scryptCb(password, Buffer.from(salt, 'base64'), expected.length, { N, r: R, p: P, maxmem: 256 * N * R }, (err, derived) =>
      err ? reject(err) : resolve(derived),
    ),
  );
  return timingSafeEqual(key, expected);
}
