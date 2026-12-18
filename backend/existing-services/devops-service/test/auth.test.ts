import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ConfigError } from '../src/config.ts';
import { Authenticator, hasRole, parseApiTokens, requireRole, sha256Hex, verifyJwt } from '../src/http/auth.ts';
import { HttpError } from '../src/http/errors.ts';
import { JWT_SECRET, sha, signJwt, testConfig, TOKENS, validClaims } from './helpers.ts';

const opts = { secret: JWT_SECRET, issuer: 'wavenexa-auth', audience: 'wavenexa-api' };
const status = (fn: () => unknown) => {
  try {
    fn();
  } catch (err) {
    return err instanceof HttpError ? err.status : -1;
  }
  return 0;
};

describe('operator tokens', () => {
  it('parses role:hash and role:label:hash', () => {
    const entries = parseApiTokens(`viewer:${sha('a')}, operator:ci-bot:${sha('b')}`);
    assert.equal(entries.length, 2);
    assert.equal(entries[0]?.role, 'viewer');
    assert.equal(entries[0]?.label, sha('a').slice(0, 8));
    assert.equal(entries[1]?.label, 'ci-bot');
  });

  it('rejects unknown roles, plaintext tokens and bad labels', () => {
    assert.throws(() => parseApiTokens(`root:${sha('a')}`), ConfigError);
    assert.throws(() => parseApiTokens('operator:not-a-hash'), ConfigError);
    assert.throws(() => parseApiTokens(`operator:bad label:${sha('a')}`), ConfigError);
  });

  it('hashes with sha256', () => {
    assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('authenticates a configured token and labels the actor without the secret', () => {
    const auth = new Authenticator(testConfig().auth);
    const p = auth.authenticate(`Bearer ${TOKENS.operator}`);
    assert.equal(p.role, 'operator');
    assert.equal(p.actor, 'token:ops');
    assert.ok(!p.actor.includes(TOKENS.operator));
  });

  it('rejects an unknown token and a malformed header', () => {
    const auth = new Authenticator(testConfig().auth);
    assert.equal(status(() => auth.authenticate('Bearer nope')), 401);
    assert.equal(status(() => auth.authenticate('Basic abc')), 401);
    assert.equal(auth.authenticate(undefined).kind, 'anonymous');
  });
});

describe('JWT verification', () => {
  it('accepts a valid HS256 token', () => {
    assert.equal(verifyJwt(signJwt(validClaims()), opts)?.email, 'ops@example.com');
  });

  it('accepts an audience array', () => {
    assert.ok(verifyJwt(signJwt(validClaims({ aud: ['other', 'wavenexa-api'] })), opts));
  });

  it('rejects a wrong signature, alg none, expiry, issuer, audience and nbf', () => {
    assert.equal(verifyJwt(signJwt(validClaims(), 'another-secret'), opts), null);
    const none = signJwt(validClaims(), JWT_SECRET, 'none');
    assert.equal(verifyJwt(none, opts), null);
    assert.equal(verifyJwt(signJwt(validClaims({ exp: Math.floor(Date.now() / 1000) - 120 })), opts), null);
    assert.equal(verifyJwt(signJwt(validClaims({ exp: undefined })), opts), null);
    assert.equal(verifyJwt(signJwt(validClaims({ iss: 'evil' })), opts), null);
    assert.equal(verifyJwt(signJwt(validClaims({ aud: 'other' })), opts), null);
    assert.equal(verifyJwt(signJwt(validClaims({ nbf: Math.floor(Date.now() / 1000) + 600 })), opts), null);
    assert.equal(verifyJwt('a.b', opts), null);
    assert.equal(verifyJwt(signJwt(validClaims()), { ...opts, secret: '' }), null);
  });

  it('maps users to roles through the email allowlists', () => {
    const auth = new Authenticator(testConfig({ DEVOPS_ADMIN_EMAILS: 'Boss@Example.com' }).auth);
    assert.equal(auth.authenticate(`Bearer ${signJwt(validClaims())}`).role, 'operator');
    assert.equal(auth.authenticate(`Bearer ${signJwt(validClaims({ email: 'boss@example.com' }))}`).role, 'admin');
    assert.equal(auth.authenticate(`Bearer ${signJwt(validClaims({ email: 'viewer@example.com' }))}`).actor, 'user:viewer@example.com');
    assert.equal(status(() => auth.authenticate(`Bearer ${signJwt(validClaims({ email: 'stranger@example.com' }))}`)), 403);
    assert.equal(status(() => auth.authenticate(`Bearer ${signJwt(validClaims({ exp: 1 }))}`)), 401);
  });
});

describe('roles', () => {
  const p = (role: 'viewer' | 'operator' | 'admin') => ({ kind: 'token' as const, actor: 't', role });

  it('orders viewer < operator < admin', () => {
    assert.ok(hasRole(p('admin'), 'operator'));
    assert.ok(hasRole(p('operator'), 'viewer'));
    assert.ok(!hasRole(p('viewer'), 'operator'));
    assert.ok(!hasRole(p('operator'), 'admin'));
  });

  it('requireRole: 401 for anonymous, 403 for too-low roles', () => {
    assert.equal(status(() => requireRole({ kind: 'anonymous', actor: 'anonymous', role: null }, 'viewer')), 401);
    assert.equal(status(() => requireRole(p('viewer'), 'operator')), 403);
    assert.equal(status(() => requireRole(p('operator'), 'operator')), 0);
  });
});

describe('configuration', () => {
  it('refuses to start in production without authentication', () => {
    assert.throws(() => testConfig({ APP_ENV: 'production', DEVOPS_API_TOKENS: '', DEVOPS_JWT_SECRET: '' }), ConfigError);
  });
});
