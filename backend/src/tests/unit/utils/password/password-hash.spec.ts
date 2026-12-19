import { describe, expect, it } from '@jest/globals';
import { scryptSync } from 'node:crypto';
import { hashPassword, needsRehash, verifyPassword } from '#app/utils/password/password-hash.js';

describe('password hashing', () => {
  it('hashes with bcrypt and a fresh salt', async () => {
    const [a, b] = await Promise.all([hashPassword('Velvet-Orbit-73!'), hashPassword('Velvet-Orbit-73!')]);
    expect(a).toMatch(/^bcrypt-sha256:\$2b\$04\$/);
    expect(a).not.toBe(b);
    await expect(verifyPassword('Velvet-Orbit-73!', a)).resolves.toBe(true);
    await expect(verifyPassword('velvet-orbit-73!', a)).resolves.toBe(false);
    expect(needsRehash(a)).toBe(false);
  });

  it('uses the whole password, past the 72 bytes bcrypt reads', async () => {
    const long = 'x'.repeat(100);
    const hash = await hashPassword(`${long}A`);
    await expect(verifyPassword(`${long}B`, hash)).resolves.toBe(false);
    await expect(verifyPassword(`${long}A`, hash)).resolves.toBe(true);
  });

  it('still accepts scrypt hashes from before, and asks to replace them', async () => {
    const salt = Buffer.from('0123456789abcdef');
    const key = scryptSync('Velvet-Orbit-73!', salt, 64, { N: 1024, r: 8, p: 1 });
    const stored = ['scrypt', 1024, 8, 1, salt.toString('base64'), key.toString('base64')].join('$');
    await expect(verifyPassword('Velvet-Orbit-73!', stored)).resolves.toBe(true);
    await expect(verifyPassword('wrong', stored)).resolves.toBe(false);
    expect(needsRehash(stored)).toBe(true);
  });

  it('refuses malformed hashes', async () => {
    for (const stored of ['', 'plain', 'scrypt$1$2', 'bcrypt-sha256:nope']) await expect(verifyPassword('x', stored)).resolves.toBe(false);
  });
});
