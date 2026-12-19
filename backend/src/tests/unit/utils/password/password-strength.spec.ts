import { describe, expect, it } from '@jest/globals';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { scorePassword } from '#app/utils/password/password-strength.js';
import { checkPasswordPolicy } from '#app/utils/password/password-policy.js';
import { isCommonPassword } from '#app/utils/password/common-passwords.js';
import { MeetsPasswordPolicy } from '#app/validators/common/meets-password-policy.js';

describe('checkPasswordPolicy', () => {
  it('accepts a compliant password', () => {
    expect(checkPasswordPolicy('Velvet-Orbit-73!').valid).toBe(true);
  });

  it.each([
    ['Sh0rt!pw', 'minLength'],
    ['alllowercase-123!', 'uppercase'],
    ['ALLUPPERCASE-123!', 'lowercase'],
    ['No-Digits-Here!!', 'digit'],
    ['NoSymbols12345ab', 'symbol'],
    ['Password123!', 'notCommon'],
    ['P@ssw0rd2024!', 'notCommon'],
  ])('%s fails %s', (pw, check) => {
    const res = checkPasswordPolicy(pw);
    expect(res.valid).toBe(false);
    expect(res.checks[check as keyof typeof res.checks]).toBe(false);
  });

  it('rejects passwords containing the email local part (case-insensitive)', () => {
    const res = checkPasswordPolicy('xJohnDoe-2025!', { email: 'johndoe@example.com' });
    expect(res.checks.notContainsEmail).toBe(false);
    expect(res.errors).toContain('Password must not contain your email address');
    expect(checkPasswordPolicy('Velvet-Orbit-73!', { email: 'johndoe@example.com' }).valid).toBe(true);
  });

  it('enforces a max length of 128', () => {
    expect(checkPasswordPolicy(`Aa1!${'x'.repeat(200)}`).checks.maxLength).toBe(false);
  });
});

describe('isCommonPassword', () => {
  it.each(['password', 'Password1', 'P@ssw0rd!', 'qwerty123', 'letmein2024!', 'passwordpassword'])(
    'flags %s',
    (pw) => expect(isCommonPassword(pw)).toBe(true),
  );
  it('does not flag random passwords', () => {
    expect(isCommonPassword('Velvet-Orbit-73!')).toBe(false);
  });
});

describe('scorePassword', () => {
  it('scores empty as 0 with a suggestion', () => {
    const r = scorePassword('');
    expect(r.score).toBe(0);
    expect(r.valid).toBe(false);
    expect(r.feedback.suggestions.length).toBeGreaterThan(0);
  });

  it('scores common passwords 0 with a warning', () => {
    const r = scorePassword('Password123!');
    expect(r.score).toBe(0);
    expect(r.feedback.warning).toMatch(/common/i);
  });

  it('increases with strength', () => {
    const scores = ['abc', 'abcdefgh', 'Tr0ub4dor&3', 'Velvet-Orbit-73!', 'correct Horse battery Staple 9!'].map(
      (p) => scorePassword(p).score,
    );
    for (let i = 1; i < scores.length; i++) expect(scores[i]).toBeGreaterThanOrEqual(scores[i - 1]);
    expect(scores[0]).toBe(0);
    expect(scores.at(-1)).toBe(4);
  });

  it('caps passwords that fail the policy at 2 even when long', () => {
    const r = scorePassword('averyveryverylongpassphrasewithoutvariety');
    expect(r.valid).toBe(false);
    expect(r.score).toBeLessThanOrEqual(2);
  });

  it('penalises personal info (name)', () => {
    const r = scorePassword('Lovelace-Orbit-73!', { userInputs: ['Ada Lovelace'] });
    expect(r.score).toBeLessThanOrEqual(1);
    expect(r.feedback.warning).toMatch(/name or email/);
  });

  it('flags keyboard sequences and repeats', () => {
    expect(scorePassword('Qwerty-Zone-91!').feedback.suggestions.join(' ')).toMatch(/keyboard/);
    expect(scorePassword('Baaaad-Zone-91!').feedback.suggestions.join(' ')).toMatch(/repeated/);
  });

  it('always returns a score in 0..4 and a matching label', () => {
    for (const pw of ['a', 'Aa1!', 'Velvet-Orbit-73!', 'ü'.repeat(30), '🔥Fire-Starter-2!']) {
      const r = scorePassword(pw);
      expect(r.score).toBeGreaterThanOrEqual(0);
      expect(r.score).toBeLessThanOrEqual(4);
      expect(['very-weak', 'weak', 'fair', 'strong', 'very-strong'][r.score]).toBe(r.label);
    }
  });
});

describe('@MeetsPasswordPolicy decorator', () => {
  class Dto {
    email!: string;
    @MeetsPasswordPolicy({ emailField: 'email' })
    password!: string;
  }

  it('passes a strong password', async () => {
    const errors = await validate(plainToInstance(Dto, { email: 'ada@example.com', password: 'Velvet-Orbit-73!' }));
    expect(errors).toHaveLength(0);
  });

  it('fails with descriptive messages', async () => {
    const errors = await validate(plainToInstance(Dto, { email: 'ada@example.com', password: 'short' }));
    expect(errors).toHaveLength(1);
    const msg = Object.values(errors[0].constraints ?? {}).join(' ');
    expect(msg).toMatch(/at least 10 characters/);
    expect(msg).toMatch(/uppercase/);
  });

  it('uses the sibling email field', async () => {
    const errors = await validate(
      plainToInstance(Dto, { email: 'velvet@example.com', password: 'Velvet-Orbit-73!' }),
    );
    expect(Object.values(errors[0].constraints ?? {}).join(' ')).toMatch(/email/);
  });

  it('rejects non-strings', async () => {
    const errors = await validate(plainToInstance(Dto, { email: 'a@b.co', password: 12345 }));
    expect(errors).toHaveLength(1);
  });
});
