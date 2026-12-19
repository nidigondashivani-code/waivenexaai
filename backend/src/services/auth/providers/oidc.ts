import { createHash, randomBytes } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Request } from 'express';
import type { AppConfigService } from '#app/config/app-config.service.js';
import type { OAuthProfile } from '#app/interfaces/auth/oauth.types.js';

type Provider = 'google' | 'microsoft';
const random = () => randomBytes(32).toString('base64url');
const digest = (value: string) => createHash('sha256').update(value).digest('base64url');
const jwks = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function endpoints(config: AppConfigService, provider: Provider) {
  if (provider === 'google') return {
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token',
    keys: 'https://www.googleapis.com/oauth2/v3/certs', issuer: 'https://accounts.google.com', tenant: '',
  };
  const tenant = (config.optional('MICROSOFT_TENANT_ID') ?? config.get('MICROSOFT_TENANT')).toLowerCase();
  if (!/^(common|organizations|consumers|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/.test(tenant)) throw Error('Invalid tenant');
  const base = 'https://login.microsoftonline.com/' + tenant;
  return {authorize: base + '/oauth2/v2.0/authorize', token: base + '/oauth2/v2.0/token',
    issuer: base + '/v2.0', keys: base + '/discovery/v2.0/keys', tenant};
}

export function identity(config: AppConfigService, provider: Provider, req: Request) {
  const credentials = config.oauthCredentials(provider)!;
  const { clientID, clientSecret } = credentials;
  const redirect = config.optional(provider.toUpperCase() + '_CALLBACK_URL') ??
    config.apiPublicUrl + '/auth/oauth/' + provider + '/callback';
  const endpoint = endpoints(config, provider);
  const cookie = 'gavox_oidc_' + provider;
  // Scoped to the callback path, so the state/nonce/PKCE cookie is only ever sent back to the callback.
  const options = {httpOnly:true, secure:config.get('COOKIE_SECURE'), sameSite:'lax' as const, path: new URL(redirect).pathname};
  return {
    start() {
      const verifier = random(), state = random(), nonce = random();
      req.res!.cookie(cookie, [state,nonce,verifier,Date.now()].join('.'), {...options,maxAge:600000});
      const query = new URLSearchParams({client_id:clientID, redirect_uri:redirect, response_type:'code',
        scope:'openid email profile', prompt:'select_account', state, nonce, code_challenge:digest(verifier), code_challenge_method:'S256'});
      req.res!.redirect(302,endpoint.authorize + '?' + query);
    },
    async finish(): Promise<OAuthProfile> {
      const [state,nonce,verifier,time] = String(req.cookies?.[cookie] ?? '').split('.');
      req.res!.clearCookie(cookie,options);
      const {code} = req.query;
      if (!state || state !== req.query.state || !nonce || !verifier || typeof code !== 'string' ||
          !(Number(time) <= Date.now() && Date.now() - Number(time) < 600000)) throw Error('Invalid OAuth request');
      const response = await fetch(endpoint.token,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
        body:new URLSearchParams({client_id:clientID,client_secret:clientSecret,code,code_verifier:verifier,
          redirect_uri:redirect,grant_type:'authorization_code'})});
      if (!response.ok) throw Error('Token exchange failed');
      const result = await response.json() as {id_token?:string};
      if (!result.id_token) throw Error('Missing ID token');
      let keys = jwks.get(endpoint.keys);
      if (!keys) { keys = createRemoteJWKSet(new URL(endpoint.keys)); jwks.set(endpoint.keys,keys); }
      const {payload:p} = await jwtVerify(result.id_token,keys,{algorithms:['RS256'], audience:clientID,
        requiredClaims:['sub','exp','iat','iss','nonce'], maxTokenAge:'10m', clockTolerance:5});
      if (!p.sub || p.nonce !== nonce || (p.azp !== undefined && p.azp !== clientID) ||
          (Array.isArray(p.aud) && p.aud.length > 1 && p.azp !== clientID)) throw Error('Invalid identity');
      if (provider === 'google') {
        if (p.iss !== endpoint.issuer && p.iss !== 'accounts.google.com') throw Error('Invalid issuer');
      } else {
        const tid = String(p.tid);
        const personal = tid === '9188040d-6c67-4c5b-b112-36a304b66dad';
        const allowed = endpoint.tenant === 'common' || endpoint.tenant === tid ||
          (endpoint.tenant === 'organizations' && !personal) || (endpoint.tenant === 'consumers' && personal);
        if (!allowed || !/^[a-f0-9-]{36}$/.test(tid) || p.iss !== 'https://login.microsoftonline.com/' + tid + '/v2.0' ||
            typeof p.oid !== 'string' || !p.oid) throw Error('Invalid tenant');
      }
      // Microsoft only sends `email` when the optional claim is configured; the sign-in name is usually the
      // address. Neither is treated as verified for Microsoft: the person confirms it with an email code.
      const claimed = typeof p.email === 'string' ? p.email
        : provider === 'microsoft' && typeof p.preferred_username === 'string' ? p.preferred_username : '';
      const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(claimed.trim()) ? claimed.trim().toLowerCase() : null;
      return {provider,providerAccountId:provider === 'google' ? p.sub : String(p.oid),
        email, emailVerified:provider === 'google' && p.email_verified === true, name: typeof p.name === 'string' ? p.name.slice(0,100) : email ?? provider,
        avatarUrl:null};
    },
  };
}
