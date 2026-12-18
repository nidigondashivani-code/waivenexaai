import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { createFoundationApp, API, type FoundationApp } from './support/foundation-app.js';
import { STRONG_PASSWORD } from './support/auth-harness.js';
import { totp } from '../src/modules/auth/services/utils/totp.js';

// Many sign-ins from one test client: lift the per-IP auth rate limit for this file.
process.env.THROTTLE_AUTH_LIMIT = '1000';

const cookieOf = (res: { headers: Record<string, unknown> }) =>
  ((res.headers['set-cookie'] as string[] | undefined) ?? []).find((c) => c.startsWith('wn_rt') || c.includes('refresh'))?.split(';')[0];

/**
 * Security end to end: personal 2FA (TOTP enrolment, recovery codes, the 2FA sign-in step),
 * organization policies (required 2FA, password policy, session timeout, IP allowlist, blocked IPs,
 * domains, OIDC SSO), members' sessions, login history, the security score, RBAC and audit.
 */
describe('Security (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  let admin: Awaited<ReturnType<FoundationApp['member']>>;
  let manager: Awaited<ReturnType<FoundationApp['member']>>;
  let member: Awaited<ReturnType<FoundationApp['member']>>;
  let ownerSecret = '';
  let ownerRecovery: string[] = [];

  beforeAll(async () => {
    f = await createFoundationApp();
    admin = await f.member('admin@example.com', 'ADMIN');
    manager = await f.member('manager@example.com', 'MANAGER');
    member = await f.member('member@example.com', 'MEMBER');
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await f?.close();
  });

  describe('personal two-factor authentication', () => {
    it('enrols with a TOTP secret, confirms with a code and returns 10 recovery codes', async () => {
      const setup = await f.http.post(`${API}/auth/mfa/setup`).set(f.as(f.owner.token)).expect(200);
      expect(setup.body.secret).toMatch(/^[A-Z2-7]{32}$/);
      expect(setup.body.otpauthUrl).toMatch(/^otpauth:\/\/totp\/WaveNexa%3Aowner%40example\.com\?secret=/);
      ownerSecret = setup.body.secret;
      const user = f.db.tables.user.find((u) => u.id === f.owner.userId)!;
      expect(user.mfaSecretEnc).toMatch(/^v1\./);
      expect(user.mfaSecretEnc).not.toContain(ownerSecret);

      await f.http.post(`${API}/auth/mfa/enable`).set(f.as(f.owner.token)).send({ code: '000000' }).expect(400)
        .expect(({ body }) => expect(body.code).toBe('MFA_CODE_INVALID'));
      const enabled = await f.http.post(`${API}/auth/mfa/enable`).set(f.as(f.owner.token)).send({ code: totp(ownerSecret) }).expect(200);
      ownerRecovery = enabled.body.recoveryCodes;
      expect(ownerRecovery).toHaveLength(10);
      expect(ownerRecovery[0]).toMatch(/^[a-z2-7]{5}-[a-z2-7]{5}$/);
      const stored = f.db.tables.user.find((u) => u.id === f.owner.userId)!;
      expect(stored.mfaEnabledAt).toBeInstanceOf(Date);
      expect(stored.mfaRecoveryCodes).toHaveLength(10);
      expect(stored.mfaRecoveryCodes).not.toContain(ownerRecovery[0]);

      const status = await f.http.get(`${API}/auth/mfa`).set(f.as(f.owner.token)).expect(200);
      expect(status.body).toMatchObject({ enabled: true, recoveryCodesRemaining: 10 });
      await f.http.post(`${API}/auth/mfa/setup`).set(f.as(f.owner.token)).expect(409);
    });

    it('requires the second factor at sign-in (code or single-use recovery code)', async () => {
      const login = await f.http.post(`${API}/auth/login`).send({ email: 'owner@example.com', password: STRONG_PASSWORD }).expect(200);
      expect(login.body).toMatchObject({ mfaRequired: true, expiresIn: 300 });
      expect(login.body.accessToken).toBeUndefined();
      expect(cookieOf(login)).toBeUndefined();

      await f.http.post(`${API}/auth/login/mfa`).send({ mfaToken: login.body.mfaToken, code: '123456' }).expect(401)
        .expect(({ body }) => expect(body.code).toBe('MFA_CODE_INVALID'));
      const ok = await f.http.post(`${API}/auth/login/mfa`).send({ mfaToken: login.body.mfaToken, recoveryCode: ownerRecovery[0] }).expect(200);
      expect(ok.body.accessToken).toBeTruthy();
      expect(cookieOf(ok)).toBeTruthy();
      // The challenge is single use.
      await f.http.post(`${API}/auth/login/mfa`).send({ mfaToken: login.body.mfaToken, recoveryCode: ownerRecovery[1] }).expect(401)
        .expect(({ body }) => expect(body.code).toBe('MFA_TOKEN_INVALID'));

      // A used recovery code never works again; the next TOTP step does.
      const again = await f.http.post(`${API}/auth/login`).send({ email: 'owner@example.com', password: STRONG_PASSWORD }).expect(200);
      await f.http.post(`${API}/auth/login/mfa`).send({ mfaToken: again.body.mfaToken, recoveryCode: ownerRecovery[0] }).expect(401);
      await f.http.post(`${API}/auth/login/mfa`).send({ mfaToken: again.body.mfaToken, code: totp(ownerSecret, Date.now() + 30_000) }).expect(200);
      const status = await f.http.get(`${API}/auth/mfa`).set(f.as(f.owner.token)).expect(200);
      expect(status.body.recoveryCodesRemaining).toBe(9);
    });

    it('destroys the challenge after 5 wrong codes', async () => {
      const login = await f.http.post(`${API}/auth/login`).send({ email: 'owner@example.com', password: STRONG_PASSWORD }).expect(200);
      for (let i = 0; i < 4; i++) {
        await f.http.post(`${API}/auth/login/mfa`).send({ mfaToken: login.body.mfaToken, code: '000001' }).expect(401)
          .expect(({ body }) => expect(body.code).toBe('MFA_CODE_INVALID'));
      }
      await f.http.post(`${API}/auth/login/mfa`).send({ mfaToken: login.body.mfaToken, code: '000001' }).expect(401)
        .expect(({ body }) => expect(body.code).toBe('MFA_TOKEN_INVALID'));
      await f.http.post(`${API}/auth/login/mfa`).send({ mfaToken: login.body.mfaToken, code: totp(ownerSecret, Date.now() + 60_000) }).expect(401)
        .expect(({ body }) => expect(body.code).toBe('MFA_TOKEN_INVALID'));
    });

    it('disables only with the password (or a code), then re-enrols', async () => {
      const setup = await f.http.post(`${API}/auth/mfa/setup`).set(f.as(member.token)).expect(200);
      await f.http.post(`${API}/auth/mfa/enable`).set(f.as(member.token)).send({ code: totp(setup.body.secret) }).expect(200);
      await f.http.post(`${API}/auth/mfa/disable`).set(f.as(member.token)).send({ password: 'Not-The-Password-1!' }).expect(401)
        .expect(({ body }) => expect(body.code).toBe('MFA_VERIFICATION_FAILED'));
      await f.http.post(`${API}/auth/mfa/disable`).set(f.as(member.token)).send({ password: STRONG_PASSWORD }).expect(200);
      const user = f.db.tables.user.find((u) => u.id === member.userId)!;
      expect(user).toMatchObject({ mfaEnabledAt: null, mfaSecretEnc: null, mfaRecoveryCodes: [] });
      await f.flush();
      const actions = f.db.tables.activityLog.filter((a) => a.actorUserId === member.userId).map((a) => a.action);
      expect(actions).toEqual(expect.arrayContaining(['auth.mfa_enabled', 'auth.mfa_disabled']));
    });
  });

  describe('organization policies', () => {
    it('lets viewers / members / managers not read security, admins manage it', async () => {
      await f.http.get(`${f.base}/security/settings`).set(f.as(member.token)).expect(403);
      await f.http.get(`${f.base}/security/settings`).set(f.as(manager.token)).expect(403);
      await f.http.patch(`${f.base}/security/authentication`).set(f.as(manager.token)).send({ passwordMinLength: 14 }).expect(403);
      const res = await f.http.get(`${f.base}/security/settings`).set(f.as(admin.token)).expect(200);
      expect(res.body).toMatchObject({ require2fa: false, passwordMinLength: 12, ipAllowlist: [], ssoEnabled: false, ssoClientSecretSet: false });
      expect(res.body.ssoClientSecretEnc).toBeUndefined();
      expect(res.body.currentIp).toBeTruthy();
    });

    it('refuses to require 2FA until the requester has it, then enforces MFA_REQUIRED', async () => {
      await f.http.patch(`${f.base}/security/authentication`).set(f.as(admin.token)).send({ require2fa: true }).expect(409)
        .expect(({ body }) => expect(body.code).toBe('MFA_REQUIRED_FOR_REQUESTER'));
      await f.http.patch(`${f.base}/security/authentication`).set(f.as(f.owner.token)).send({ require2fa: true }).expect(200);
      await f.http.get(`${f.base}/departments`).set(f.as(member.token)).expect(403)
        .expect(({ body }) => expect(body.code).toBe('MFA_REQUIRED'));
      await f.http.get(`${f.base}/departments`).set(f.as(f.owner.token)).expect(200);
      await f.http.patch(`${f.base}/security/authentication`).set(f.as(f.owner.token)).send({ require2fa: false }).expect(200);
      await f.http.get(`${f.base}/departments`).set(f.as(member.token)).expect(200);
    });

    it('validates and stores the password / session policy, and enforces it on password change', async () => {
      await f.http.patch(`${f.base}/security/authentication`).set(f.as(admin.token)).send({ passwordMinLength: 6 }).expect(400);
      await f.http.patch(`${f.base}/security/authentication`).set(f.as(admin.token)).send({ sessionTimeoutMinutes: 5 }).expect(400);
      await f.http.patch(`${f.base}/security/authentication`).set(f.as(admin.token)).send({ allowedLoginMethods: ['fax'] }).expect(400);
      await f.http.patch(`${f.base}/security/authentication`).set(f.as(admin.token)).send({ allowedLoginMethods: ['sso'] }).expect(400)
        .expect(({ body }) => expect(body.code).toBe('SSO_NOT_CONFIGURED'));
      const res = await f.http
        .patch(`${f.base}/security/authentication`)
        .set(f.as(admin.token))
        .send({ passwordMinLength: 18, passwordRequireSymbol: true, passwordExpiryDays: 90, maxSessionsPerUser: 5, allowedLoginMethods: ['password', 'google'] })
        .expect(200);
      expect(res.body).toMatchObject({ passwordMinLength: 18, passwordExpiryDays: 90, allowedLoginMethods: ['password', 'google'] });

      const security = await f.http.get(`${API}/auth/security`).set(f.as(member.token)).expect(200);
      expect(security.body.policy).toMatchObject({ passwordMinLength: 18, passwordExpiryDays: 90 });
      expect(security.body.passwordExpired).toBe(false);

      await f.http.post(`${API}/auth/password`).set(f.as(member.token)).send({ currentPassword: 'wrong', newPassword: 'Another-Secret-88!' }).expect(400)
        .expect(({ body }) => expect(body.code).toBe('INVALID_CURRENT_PASSWORD'));
      await f.http.post(`${API}/auth/password`).set(f.as(member.token)).send({ currentPassword: STRONG_PASSWORD, newPassword: 'Short-Secret-88!' }).expect(400)
        .expect(({ body }) => {
          expect(body.code).toBe('WEAK_PASSWORD');
          expect(JSON.stringify(body.message)).toContain('18 characters');
        });
      const ok = await f.http
        .post(`${API}/auth/password`)
        .set(f.as(member.token))
        .send({ currentPassword: STRONG_PASSWORD, newPassword: 'Considerably-Longer-Secret-88!' })
        .expect(200);
      expect(ok.body.success).toBe(true);
      await f.http.post(`${API}/auth/login`).send({ email: 'member@example.com', password: 'Considerably-Longer-Secret-88!' }).expect(200);
      await f.flush();
      expect(f.db.tables.activityLog.some((a) => a.action === 'auth.password_changed' && a.actorUserId === member.userId)).toBe(true);
    });

    it('ends refresh of sessions idle longer than the session timeout', async () => {
      await f.http.patch(`${f.base}/security/authentication`).set(f.as(admin.token)).send({ sessionTimeoutMinutes: 30 }).expect(200);
      const login = await f.http.post(`${API}/auth/login`).send({ email: 'manager@example.com', password: STRONG_PASSWORD }).expect(200);
      const cookie = cookieOf(login)!;
      const session = f.db.tables.session.find((s) => s.id === login.body.session.id)!;
      session.lastUsedAt = new Date(Date.now() - 2 * 3600_000);
      await f.http.post(`${API}/auth/refresh`).set('Cookie', cookie).expect(401)
        .expect(({ body }) => expect(body.code).toBe('SESSION_EXPIRED'));
      expect(f.db.tables.session.find((s) => s.id === session.id)!.revokedReason).toBe('IDLE_TIMEOUT');
      await f.http.patch(`${f.base}/security/authentication`).set(f.as(admin.token)).send({ sessionTimeoutMinutes: null, maxSessionsPerUser: null }).expect(200);
    });

    it('rejects an IP allowlist that would lock the requester out', async () => {
      await f.http.put(`${f.base}/security/ip-allowlist`).set(f.as(admin.token)).send({ ipAllowlist: ['not-an-ip'] }).expect(400)
        .expect(({ body }) => expect(body.code).toBe('INVALID_CIDR'));
      await f.http.put(`${f.base}/security/ip-allowlist`).set(f.as(admin.token)).send({ ipAllowlist: ['10.0.0.0/8'] }).expect(409)
        .expect(({ body }) => expect(body.code).toBe('IP_ALLOWLIST_WOULD_LOCK_OUT'));
      const ok = await f.http.put(`${f.base}/security/ip-allowlist`).set(f.as(admin.token)).send({ ipAllowlist: ['127.0.0.0/8', '::1'] }).expect(200);
      expect(ok.body.ipAllowlist).toEqual(['127.0.0.0/8', '::1']);
      await f.http.get(`${f.base}/departments`).set(f.as(member.token)).expect(200);
      await f.http.put(`${f.base}/security/ip-allowlist`).set(f.as(admin.token)).send({ ipAllowlist: [] }).expect(200);
    });

    it('blocks and unblocks IPs, never the requester\'s own', async () => {
      const created = await f.http.post(`${f.base}/security/blocked-ips`).set(f.as(admin.token)).send({ cidr: '203.0.113.0/24', reason: 'Abuse' }).expect(201);
      expect(created.body).toMatchObject({ cidr: '203.0.113.0/24', reason: 'Abuse', expiresAt: null });
      await f.http.post(`${f.base}/security/blocked-ips`).set(f.as(admin.token)).send({ cidr: '203.0.113.0/24' }).expect(409)
        .expect(({ body }) => expect(body.code).toBe('IP_ALREADY_BLOCKED'));
      await f.http.post(`${f.base}/security/blocked-ips`).set(f.as(admin.token)).send({ cidr: '999.1.1.1' }).expect(400);
      await f.http.post(`${f.base}/security/blocked-ips`).set(f.as(admin.token)).send({ cidr: '127.0.0.1' }).expect(409)
        .expect(({ body }) => expect(body.code).toBe('IP_BLOCK_WOULD_LOCK_OUT'));
      await f.http.post(`${f.base}/security/blocked-ips`).set(f.as(admin.token)).send({ cidr: '198.51.100.7', expiresAt: '2001-01-01T00:00:00Z' }).expect(400);
      const list = await f.http.get(`${f.base}/security/blocked-ips`).set(f.as(admin.token)).expect(200);
      expect(list.body.items).toHaveLength(1);
      expect(list.body.items[0]).toMatchObject({ active: true, createdBy: { id: admin.userId } });
      await f.http.delete(`${f.base}/security/blocked-ips/${created.body.id}`).set(f.as(admin.token)).expect(200);
      await f.http.delete(`${f.base}/security/blocked-ips/${created.body.id}`).set(f.as(admin.token)).expect(404);
    });

    it('normalises allowed domains and mirrors them to organization settings', async () => {
      await f.http.put(`${f.base}/security/domains`).set(f.as(admin.token)).send({ allowedDomains: ['not a domain'] }).expect(400);
      const res = await f.http.put(`${f.base}/security/domains`).set(f.as(admin.token)).send({ allowedDomains: [' Acme.COM '] }).expect(200);
      expect(res.body.allowedDomains).toEqual(['acme.com']);
      expect(f.db.tables.organizationSettings.find((s) => s.organizationId === f.orgId)!.allowedEmailDomains).toEqual(['acme.com']);
      await f.http.put(`${f.base}/security/domains`).set(f.as(admin.token)).send({ allowedDomains: [] }).expect(200);
    });

    it('configures OIDC SSO after validating discovery; secret encrypted, never returned; SAML refused', async () => {
      await f.http.put(`${f.base}/security/sso`).set(f.as(admin.token))
        .send({ protocol: 'saml', issuer: 'https://idp.acme.com', clientId: 'x', clientSecret: 'y' }).expect(400)
        .expect(({ body }) => expect(body.code).toBe('SSO_PROTOCOL_NOT_SUPPORTED'));

      const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = String(input);
        if (url === 'https://login.acme.com/.well-known/openid-configuration') {
          return new Response(JSON.stringify({
            issuer: 'https://login.acme.com',
            authorization_endpoint: 'https://login.acme.com/authorize',
            token_endpoint: 'https://login.acme.com/token',
            jwks_uri: 'https://login.acme.com/jwks',
          }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        return new Response(JSON.stringify({ issuer: 'https://evil.example.com' }), { status: 200 });
      });
      await f.http.put(`${f.base}/security/sso`).set(f.as(admin.token))
        .send({ protocol: 'oidc', issuer: 'https://other.acme.com', clientId: 'wn', clientSecret: 'shh' }).expect(400)
        .expect(({ body }) => expect(body.code).toBe('SSO_DISCOVERY_FAILED'));
      const res = await f.http.put(`${f.base}/security/sso`).set(f.as(admin.token))
        .send({ protocol: 'oidc', issuer: 'https://login.acme.com', clientId: 'wavenexa', clientSecret: 'super-secret-value', enforced: true })
        .expect(200);
      fetchMock.mockRestore();
      expect(res.body.settings).toMatchObject({
        ssoEnabled: true, ssoEnforced: true, ssoProtocol: 'oidc', ssoIssuer: 'https://login.acme.com', ssoClientId: 'wavenexa', ssoClientSecretSet: true,
      });
      expect(res.body.settings.allowedLoginMethods).toContain('sso');
      expect(res.body.discovery.tokenEndpoint).toBe('https://login.acme.com/token');
      expect(JSON.stringify(res.body)).not.toContain('super-secret-value');
      const row = f.db.tables.securitySettings.find((s) => s.organizationId === f.orgId)!;
      expect(row.ssoClientSecretEnc).toMatch(/^v1\./);

      const removed = await f.http.delete(`${f.base}/security/sso`).set(f.as(admin.token)).expect(200);
      expect(removed.body).toMatchObject({ ssoEnabled: false, ssoClientSecretSet: false });
      expect(removed.body.allowedLoginMethods).not.toContain('sso');
    });

    it('signs members in through the OIDC provider (state, PKCE, nonce, membership rules, auto-provisioning)', async () => {
      const slug = f.db.tables.organization.find((o) => o.id === f.orgId)!.slug as string;
      let nonce = '';
      let tokenRequest: { body: string; auth: string | null } | null = null;
      let email = 'new.person@acme.com';
      const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
      const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = String(input);
        if (url === 'https://login.acme.com/.well-known/openid-configuration') {
          return new Response(JSON.stringify({
            issuer: 'https://login.acme.com',
            authorization_endpoint: 'https://login.acme.com/authorize',
            token_endpoint: 'https://login.acme.com/token',
          }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        if (url === 'https://login.acme.com/token') {
          tokenRequest = { body: String(init?.body), auth: new Headers(init?.headers).get('authorization') };
          const idToken = [b64({ alg: 'RS256' }), b64({
            iss: 'https://login.acme.com', aud: 'wavenexa', exp: Math.floor(Date.now() / 1000) + 300, nonce,
            sub: 'idp-1', email, email_verified: true, name: 'New Person',
          }), 'sig'].join('.');
          return new Response(JSON.stringify({ id_token: idToken, access_token: 'at' }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        return new Response('{}', { status: 404 });
      });

      const start = async () => {
        const res = await f.http.get(`${API}/sso/${slug}/start`).expect(302);
        const to = new URL(res.headers.location as string);
        nonce = to.searchParams.get('nonce')!;
        const stateCookie = ((res.headers['set-cookie'] as unknown as string[]) ?? []).find((c) => c.startsWith('wn_sso_state='))!.split(';')[0]!;
        return { to, state: to.searchParams.get('state')!, stateCookie };
      };
      const finish = (st: { state: string; stateCookie: string }) =>
        f.http.get(`${API}/sso/callback?code=the-code&state=${st.state}`).set('Cookie', st.stateCookie).expect(302);
      const outcome = (res: { headers: Record<string, unknown> }) => new URL(res.headers.location as string).searchParams;

      // Not configured yet
      expect(outcome(await f.http.get(`${API}/sso/${slug}/start`).expect(302)).get('error')).toBe('SSO_NOT_AVAILABLE');
      await f.http.put(`${f.base}/security/sso`).set(f.as(admin.token))
        .send({ protocol: 'oidc', issuer: 'https://login.acme.com', clientId: 'wavenexa', clientSecret: 'super-secret-value', autoProvision: false })
        .expect(200);
      const settings = await f.http.get(`${f.base}/security/settings`).set(f.as(admin.token)).expect(200);
      expect(settings.body.ssoRedirectUri).toMatch(/\/sso\/callback$/);
      expect(settings.body.ssoSignInUrl).toContain(`/sso/${slug}/start`);

      const first = await start();
      expect(first.to.origin + first.to.pathname).toBe('https://login.acme.com/authorize');
      expect(first.to.searchParams.get('code_challenge_method')).toBe('S256');
      expect(first.to.searchParams.get('scope')).toBe('openid email profile');
      // A forged state (cookie mismatch) is refused before any token exchange
      const forged = await f.http.get(`${API}/sso/callback?code=x&state=${first.state}`).set('Cookie', 'wn_sso_state=other').expect(302);
      expect(outcome(forged).get('error')).toBe('SSO_STATE_INVALID');
      // Unknown person without auto-provisioning
      expect(outcome(await finish(await start())).get('error')).toBe('SSO_NOT_A_MEMBER');
      expect(tokenRequest!.auth).toBe(`Basic ${Buffer.from('wavenexa:super-secret-value').toString('base64')}`);
      expect(tokenRequest!.body).toContain('code_verifier=');

      // Existing member whose only organization is this one
      email = 'member@example.com';
      const ok = await finish(await start());
      expect(outcome(ok).get('status')).toBe('success');
      expect(cookieOf(ok)).toBeTruthy();
      // A state is single-use
      const replay = await start();
      await finish(replay);
      expect(outcome(await finish(replay)).get('error')).toBe('SSO_STATE_INVALID');

      // Auto-provisioning creates the account and an active membership
      await f.http.put(`${f.base}/security/sso`).set(f.as(admin.token))
        .send({ protocol: 'oidc', issuer: 'https://login.acme.com', clientId: 'wavenexa', autoProvision: true })
        .expect(200);
      email = 'new.person@acme.com';
      expect(outcome(await finish(await start())).get('status')).toBe('success');
      const created = f.db.tables.user.find((u) => u.email === 'new.person@acme.com')!;
      expect(created).toMatchObject({ name: 'New Person', passwordHash: null });
      expect(f.db.tables.membership.find((m) => m.userId === created.id)).toMatchObject({ organizationId: f.orgId, role: 'MEMBER', status: 'ACTIVE' });

      // A nonce mismatch (token for another sign-in) is refused
      const st = await start();
      nonce = 'tampered';
      expect(outcome(await finish(st)).get('error')).toBe('SSO_TOKEN_INVALID');

      fetchMock.mockRestore();
      await f.http.delete(`${f.base}/security/sso`).set(f.as(admin.token)).expect(200);
    });
  });

  describe('members\' sessions, login history and score', () => {
    it('lists members\' sessions and lets admins sign them out (not the owner\'s)', async () => {
      const list = await f.http.get(`${f.base}/security/sessions?userId=${member.userId}`).set(f.as(admin.token)).expect(200);
      expect(list.body.total).toBeGreaterThan(0);
      expect(list.body.items[0]).toMatchObject({ user: { id: member.userId }, deviceLabel: expect.any(String) });
      await f.http.delete(`${f.base}/security/sessions/${list.body.items[0].id}`).set(f.as(admin.token)).expect(200);

      const ownerSessions = await f.http.get(`${f.base}/security/sessions?userId=${f.owner.userId}`).set(f.as(admin.token)).expect(200);
      await f.http.delete(`${f.base}/security/sessions/${ownerSessions.body.items[0].id}`).set(f.as(admin.token)).expect(403)
        .expect(({ body }) => expect(body.code).toBe('CANNOT_MANAGE_HIGHER_ROLE'));

      const all = await f.http.post(`${f.base}/security/sessions/revoke-all`).set(f.as(admin.token)).send({ userId: member.userId }).expect(200);
      expect(all.body.revokedCount).toBeGreaterThan(0);
      const after = await f.http.get(`${f.base}/security/sessions?userId=${member.userId}`).set(f.as(admin.token)).expect(200);
      expect(after.body.total).toBe(0);
      await f.http.get(`${f.base}/security/sessions`).set(f.as(manager.token)).expect(403);
    });

    it('shows successful and failed sign-ins of members', async () => {
      await f.http.post(`${API}/auth/login`).send({ email: 'manager@example.com', password: 'Wrong-Password-9!' }).expect(401);
      await f.flush();
      const failed = await f.http.get(`${f.base}/security/login-history?status=failed&userId=${manager.userId}`).set(f.as(admin.token)).expect(200);
      expect(failed.body.items[0]).toMatchObject({ success: false, reason: 'invalid password', user: { id: manager.userId } });
      const all = await f.http.get(`${f.base}/security/login-history`).set(f.as(admin.token)).expect(200);
      expect(all.body.items.some((i: { success: boolean; method: string | null }) => i.success && i.method)).toBe(true);
      const outsider = await f.signUp('outsider@example.com');
      const ids = all.body.items.map((i: { user: { id: string } | null }) => i.user?.id);
      expect(ids).not.toContain(outsider.userId);
    });

    it('scores the security posture with the documented shape', async () => {
      const res = await f.http.get(`${f.base}/security/score`).set(f.as(admin.token)).expect(200);
      expect(res.body.score).toBeGreaterThanOrEqual(0);
      expect(res.body.score).toBeLessThanOrEqual(100);
      const keys = res.body.factors.map((x: { key: string }) => x.key);
      expect(keys).toEqual(['require_2fa', 'mfa_adoption', 'password_policy', 'session_timeout', 'ip_allowlist', 'sso', 'stale_api_keys']);
      expect(res.body.factors.reduce((t: number, x: { weight: number }) => t + x.weight, 0)).toBe(100);
      for (const factor of res.body.factors) expect(factor).toEqual({ key: expect.any(String), label: expect.any(String), passed: expect.any(Boolean), weight: expect.any(Number), hint: expect.any(String) });
      expect(res.body.factors.find((x: { key: string }) => x.key === 'password_policy').passed).toBe(true);
      expect(res.body.factors.find((x: { key: string }) => x.key === 'require_2fa').passed).toBe(false);

      await f.http.patch(`${f.base}/security/authentication`).set(f.as(f.owner.token)).send({ require2fa: true }).expect(200);
      const after = await f.http.get(`${f.base}/security/score`).set(f.as(f.owner.token)).expect(200);
      expect(after.body.score).toBeGreaterThan(res.body.score);
      await f.http.patch(`${f.base}/security/authentication`).set(f.as(f.owner.token)).send({ require2fa: false }).expect(200);
    });

    it('audits every policy change', async () => {
      await f.flush();
      const audits = f.db.tables.auditLog.filter((a) => a.organizationId === f.orgId && a.module === 'security');
      expect(audits.map((a) => a.entityType)).toEqual(expect.arrayContaining(['SecuritySettings', 'BlockedIp', 'Session', 'UserSessions']));
      expect(JSON.stringify(audits)).not.toContain('super-secret-value');
      const activity = f.db.tables.activityLog.filter((a) => a.organizationId === f.orgId).map((a) => a.action);
      expect(activity).toEqual(expect.arrayContaining(['security.settings_updated', 'security.ip_blocked', 'security.ip_unblocked', 'security.session_revoked']));
    });
  });
});
