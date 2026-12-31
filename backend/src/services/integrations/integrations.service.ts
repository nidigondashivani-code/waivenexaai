import { BadRequestException, ConflictException, NotFoundException } from '#app/utils/http-exceptions.js';
import { Logger } from '#app/logs/logger.js';
import { createHash, randomBytes } from 'node:crypto';
import { CacheService } from '#app/services/cache/cache.service.js';
import { RequestContext } from '#app/utils/request-context.js';
import { DomainEventsService } from '#app/events/domain-events.service.js';
import { EncryptionService } from '#app/services/security/encryption.service.js';
import { AppConfigService } from '#app/config/app-config.service.js';
import { AuditService } from '#app/services/audit/audit.service.js';
import type { UserSummary } from '#app/models/user-summary.js';
import type { ConnectIntegrationDto, ListIntegrationsQueryDto, StartOAuthDto } from '#app/dto/integrations/integration.dto.js';
import { clientEnvName, getProvider, INTEGRATION_PROVIDERS, type OAuthSpec, type ProviderDefinition } from '#app/constants/integrations/integration-catalog.js';
import { IntegrationHttpError } from '#app/services/integrations/exceptions/integration-http.error.js';
import { postForm, runCheck } from '#app/utils/integrations/integration-http.js';
import { pick, pickText } from '#app/utils/json-path.js';
import { IntegrationsRepository, type IntegrationRow } from '#app/repositories/integrations/integrations.repository.js';
import type { PlanAccessService } from '#app/services/billing/plan-access.service.js';

const MODULE = 'integrations';
const STATE_TTL_SECONDS = 600;
/** Refresh OAuth tokens this long before they expire. */
const REFRESH_SKEW_MS = 60_000;

/** Decrypted `credentialsEnc`. */
interface StoredCredentials {
  /** Secret field values (API keys, tokens, client secrets) */
  fields: Record<string, string>;
  oauth?: { accessToken: string; refreshToken?: string; tokenType?: string; expiresAt?: string | null };
}

/** What the OAuth `state` points to (cached, single use, keyed by the state's SHA-256). */
interface OAuthState {
  organizationId: string;
  provider: string;
  userId: string;
  userEmail: string | null;
  codeVerifier: string | null;
  /** Encrypted { config, secrets } for custom-oauth */
  pending: string | null;
}

interface Actor {
  id: string;
  email: string | null;
}

interface OAuthToken {
  accessToken: string;
  refreshToken?: string;
  tokenType?: string;
  scope: string | null;
  expiresAt: string | null;
  /** The provider's full response, for `keepFromToken` paths. */
  raw: unknown;
}

/** Errors are reported by the provider, not caused by whoever clicked: notify every integration manager. */
const SYSTEM_ACTOR = { type: 'system' as const, id: null, label: 'System' };
const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
const mask = (v: string) => (v.length <= 8 ? '••••••••' : `${v.slice(0, 4)}••••${v.slice(-4)}`);

/**
 * Connects organizations to third-party providers: credential-based connections verified with a
 * live call, OAuth 2.0 authorization-code connections (PKCE where supported, single-use hashed state,
 * token refresh), connection tests, reconnect and disconnect. Secrets are AES-256-GCM encrypted and
 * never leave the server; responses carry masked hints only.
 */
export class IntegrationsService {
  private readonly logger = new Logger('Integrations');

  constructor(
    private readonly repo: IntegrationsRepository,
    private readonly encryption: EncryptionService,
    private readonly cache: CacheService,
    private readonly config: AppConfigService,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
    private readonly planAccess?: PlanAccessService,
  ) {}

  // ── Catalog ────────────────────────────────────────────────────────────────

  async catalog(organizationId: string, q: ListIntegrationsQueryDto) {
    const rows = await this.repo.findAll(organizationId);
    const users = await this.repo.users(rows.map((r) => r.connectedById));
    const byProvider = new Map(rows.map((r) => [r.provider, r]));
    const needle = q.search?.toLowerCase();
    return INTEGRATION_PROVIDERS.filter(
      (p) =>
        (!q.category || p.category.toLowerCase() === q.category.toLowerCase()) &&
        (!needle || [p.name, p.description, p.category, p.key].some((s) => s.toLowerCase().includes(needle))),
    ).map((p) => this.view(p, byProvider.get(p.key) ?? null, users));
  }

  async get(organizationId: string, key: string) {
    const def = this.provider(key);
    return this.viewOf(def, await this.repo.find(organizationId, key));
  }

  // ── Credential connections ─────────────────────────────────────────────────

  async connect(organizationId: string, actor: Actor, key: string, dto: ConnectIntegrationDto) {
    if (key.toLowerCase().includes('whatsapp')) {
      await this.planAccess?.assertFeature(organizationId, 'whatsapp');
    }
    const def = this.provider(key);
    if (def.authType === 'oauth2') {
      throw new BadRequestException({ message: `${def.name} connects with OAuth. Use the OAuth flow instead.`, code: 'INTEGRATION_OAUTH_REQUIRED' });
    }
    const before = await this.repo.find(organizationId, key);
    const stored = before?.credentialsEnc ? this.decrypt(before.credentialsEnc) : null;
    const { config, secrets } = this.validateFields(def, dto.fields ?? {}, stored?.fields ?? {}, before ? this.configOf(before) : {});

    let label: string | null;
    try {
      label = await runCheck(def, { fields: { ...config, ...secrets }, config });
    } catch (err) {
      throw new BadRequestException({ message: (err as Error).message, code: 'INTEGRATION_VERIFICATION_FAILED' });
    }
    const now = new Date();
    const after = await this.repo.upsert(organizationId, key, {
      status: 'CONNECTED',
      accountLabel: dto.accountLabel || label || before?.accountLabel || null,
      config,
      credentialsEnc: this.encryption.encryptJson({ fields: secrets } satisfies StoredCredentials),
      scopes: def.scopes,
      connectedById: actor.id,
      connectedAt: before?.status === 'CONNECTED' ? (before.connectedAt ?? now) : now,
      tokenExpiresAt: null,
      lastCheckedAt: now,
      lastError: null,
    });
    await this.recordConnection(def, before, after);
    return this.viewOf(def, after);
  }

  // ── OAuth ──────────────────────────────────────────────────────────────────

  async startOAuth(organizationId: string, actor: Actor, key: string, dto: StartOAuthDto): Promise<{ authorizeUrl: string }> {
    const def = this.provider(key);
    if (def.authType !== 'oauth2') {
      throw new BadRequestException({ message: `${def.name} does not use OAuth. Connect it with credentials.`, code: 'INTEGRATION_OAUTH_NOT_SUPPORTED' });
    }
    let pending: { config: Record<string, string>; secrets: Record<string, string> } | null = null;
    if (def.fields.length) {
      const existing = await this.repo.find(organizationId, key);
      const stored = existing?.credentialsEnc ? this.decrypt(existing.credentialsEnc) : null;
      pending = this.validateFields(def, dto.fields ?? {}, stored?.fields ?? {}, existing ? this.configOf(existing) : {});
    }
    return { authorizeUrl: await this.authorizeUrl(organizationId, actor, def, pending) };
  }

  /** Handles the provider's redirect; returns the dashboard URL to send the browser to. */
  async completeOAuth(key: string, query: Record<string, unknown>): Promise<string> {
    const str = (k: string) => (typeof query[k] === 'string' ? (query[k] as string) : undefined);
    const back = (result: 'connected' | 'error', message?: string) => {
      const qs = new URLSearchParams({ provider: key, result, ...(message ? { message: message.slice(0, 300) } : {}) });
      return `${this.config.frontendUrl}/dashboard/integrations?${qs}`;
    };
    const def = getProvider(key);
    const stateParam = str('state');
    if (!def || def.authType !== 'oauth2' || !stateParam) return back('error', 'Invalid authorization response.');
    const cacheKey = `integration:oauth:${sha256(stateParam)}`;
    const state = await this.cache.get<OAuthState>(cacheKey);
    await this.cache.del(cacheKey);
    if (!state || state.provider !== key) return back('error', 'This connection request expired. Please start again.');

    RequestContext.patch({ userId: state.userId, userEmail: state.userEmail ?? undefined, organizationId: state.organizationId });
    if (str('error')) return back('error', str('error_description') ?? `Authorization was not granted (${str('error')}).`);
    const code = str('code');
    if (!code) return back('error', 'The provider did not return an authorization code.');

    const pending = state.pending
      ? this.encryption.decryptJson<{ config: Record<string, string>; secrets: Record<string, string> }>(state.pending)
      : null;
    try {
      const client = this.oauthClient(def, pending);
      const token = await this.tokenRequest(client.spec, client, {
        grant_type: 'authorization_code',
        code,
        redirect_uri: this.redirectUri(key),
        code_verifier: state.codeVerifier ?? undefined,
      });
      const before = await this.repo.find(state.organizationId, key);
      const config: Record<string, string> = { ...(pending?.config ?? {}) };
      for (const [name, path] of Object.entries(client.spec.keepFromToken ?? {})) {
        const v = pick(token.raw, path);
        if (typeof v === 'string' || typeof v === 'number') config[name] = String(v);
      }
      const credentials: StoredCredentials = {
        fields: pending?.secrets ?? {},
        oauth: {
          accessToken: token.accessToken,
          refreshToken: token.refreshToken,
          tokenType: token.tokenType ?? 'Bearer',
          expiresAt: token.expiresAt,
        },
      };
      let label: string | null = null;
      let lastError: string | null = null;
      try {
        label = await runCheck(def, { fields: credentials.fields, config, accessToken: token.accessToken });
      } catch (err) {
        lastError = (err as Error).message;
      }
      const granted = token.scope?.trim() ? token.scope.split(/[\s,]+/).filter(Boolean) : client.scopes;
      const now = new Date();
      const after = await this.repo.upsert(state.organizationId, key, {
        status: lastError ? 'ERROR' : 'CONNECTED',
        accountLabel: label ?? (config.teamName || before?.accountLabel || null),
        config,
        credentialsEnc: this.encryption.encryptJson(credentials),
        scopes: granted,
        connectedById: state.userId,
        connectedAt: now,
        tokenExpiresAt: token.expiresAt ? new Date(token.expiresAt) : null,
        lastCheckedAt: now,
        lastError,
      });
      await this.recordConnection(def, before, after);
      return lastError ? back('error', `Connected, but the connection check failed: ${lastError}`) : back('connected');
    } catch (err) {
      this.logger.warn(`OAuth callback for ${key} failed: ${(err as Error).message}`);
      return back('error', err instanceof IntegrationHttpError ? err.message : 'The provider did not accept the authorization code.');
    }
  }

  // ── Test / reconnect / disconnect ──────────────────────────────────────────

  async test(organizationId: string, key: string) {
    const def = this.provider(key);
    const before = await this.requireConnected(organizationId, def);
    const after = await this.verify(def, before);
    return this.viewOf(def, after);
  }

  async reconnect(organizationId: string, actor: Actor, key: string) {
    const def = this.provider(key);
    if (def.authType === 'oauth2') {
      const row = await this.repo.find(organizationId, key);
      let pending: { config: Record<string, string>; secrets: Record<string, string> } | null = null;
      if (def.fields.length) {
        const stored = row?.credentialsEnc ? this.decrypt(row.credentialsEnc) : null;
        if (!row || !stored) {
          throw new ConflictException({ message: `Connect ${def.name} first: its client details are not stored.`, code: 'INTEGRATION_NOT_CONNECTED' });
        }
        pending = { config: this.configOf(row), secrets: stored.fields };
      }
      const authorizeUrl = await this.authorizeUrl(organizationId, actor, def, pending);
      return { authorizeUrl, provider: await this.viewOf(def, row) };
    }
    const before = await this.requireConnected(organizationId, def);
    const after = await this.verify(def, before);
    if (after.status === 'CONNECTED' && before.status !== 'CONNECTED') {
      this.events.publish('integration.updated', organizationId, this.eventData(def, after), { target: { type: 'integration', id: after.id } });
    }
    return { authorizeUrl: null, provider: await this.viewOf(def, after) };
  }

  async disconnect(organizationId: string, key: string) {
    const def = this.provider(key);
    const before = await this.repo.find(organizationId, key);
    if (!before || before.status === 'DISCONNECTED') {
      throw new NotFoundException({ message: `${def.name} is not connected`, code: 'INTEGRATION_NOT_CONNECTED' });
    }
    const after = await this.repo.update(before.id, {
      status: 'DISCONNECTED',
      credentialsEnc: null,
      tokenExpiresAt: null,
      lastError: null,
    });
    await this.audit.updated(MODULE, 'Integration', before, after, organizationId);
    this.events.publish('integration.disconnected', organizationId, this.eventData(def, after), { target: { type: 'integration', id: after.id } });
    return this.viewOf(def, after);
  }

  // ── Internals ──────────────────────────────────────────────────────────────

  /** Live check (refreshing an expiring OAuth token first). Updates status; publishes integration.error on failure. */
  private async verify(def: ProviderDefinition, row: IntegrationRow): Promise<IntegrationRow> {
    const creds = this.decrypt(row.credentialsEnc!);
    const config = this.configOf(row);
    let label: string | null = null;
    let error: string | null = null;
    const updates: Record<string, unknown> = {};
    try {
      if (creds.oauth && def.authType === 'oauth2') {
        const refreshed = await this.refreshIfNeeded(def, row, creds, config);
        if (refreshed) {
          updates.credentialsEnc = this.encryption.encryptJson(refreshed);
          updates.tokenExpiresAt = refreshed.oauth?.expiresAt ? new Date(refreshed.oauth.expiresAt) : null;
          creds.oauth = refreshed.oauth;
        }
      }
      label = await runCheck(def, { fields: { ...config, ...creds.fields }, config, accessToken: creds.oauth?.accessToken });
    } catch (err) {
      error = (err as Error).message;
    }
    const after = await this.repo.update(row.id, {
      ...updates,
      status: error ? 'ERROR' : 'CONNECTED',
      lastCheckedAt: new Date(),
      lastError: error,
      ...(label ? { accountLabel: label } : {}),
    });
    if (after.status !== row.status) await this.audit.updated(MODULE, 'Integration', row, after, row.organizationId);
    if (error && row.status !== 'ERROR') {
      this.events.publish('integration.error', row.organizationId, { ...this.eventData(def, after), error }, {
        actor: SYSTEM_ACTOR,
        target: { type: 'integration', id: row.id },
      });
    }
    return after;
  }

  private async refreshIfNeeded(
    def: ProviderDefinition,
    row: IntegrationRow,
    creds: StoredCredentials,
    config: Record<string, string>,
  ): Promise<StoredCredentials | null> {
    const expiresAt = creds.oauth?.expiresAt ? new Date(creds.oauth.expiresAt).getTime() : null;
    if (!expiresAt || expiresAt - REFRESH_SKEW_MS > Date.now()) return null;
    if (!creds.oauth?.refreshToken) throw new Error('The access token expired and no refresh token was granted. Reconnect the integration.');
    const client = this.oauthClient(def, def.fields.length ? { config, secrets: creds.fields } : null);
    const token = await this.tokenRequest(client.spec, client, { grant_type: 'refresh_token', refresh_token: creds.oauth.refreshToken });
    this.logger.log(`Refreshed the ${def.key} token of integration ${row.id}`);
    return {
      fields: creds.fields,
      oauth: {
        accessToken: token.accessToken,
        refreshToken: token.refreshToken ?? creds.oauth.refreshToken,
        tokenType: token.tokenType ?? creds.oauth.tokenType,
        expiresAt: token.expiresAt,
      },
    };
  }

  private async authorizeUrl(
    organizationId: string,
    actor: Actor,
    def: ProviderDefinition,
    pending: { config: Record<string, string>; secrets: Record<string, string> } | null,
  ): Promise<string> {
    const client = this.oauthClient(def, pending);
    const state = randomBytes(32).toString('base64url');
    const codeVerifier = client.spec.pkce ? randomBytes(48).toString('base64url') : null;
    const entry: OAuthState = {
      organizationId,
      provider: def.key,
      userId: actor.id,
      userEmail: actor.email,
      codeVerifier,
      pending: pending ? this.encryption.encryptJson(pending) : null,
    };
    await this.cache.set(`integration:oauth:${sha256(state)}`, entry, STATE_TTL_SECONDS);
    const url = new URL(client.spec.authorizeUrl);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', client.clientId);
    url.searchParams.set('redirect_uri', this.redirectUri(def.key));
    if (client.scopes.length) url.searchParams.set('scope', client.scopes.join(client.spec.scopeSeparator ?? ' '));
    url.searchParams.set('state', state);
    if (codeVerifier) {
      url.searchParams.set('code_challenge', createHash('sha256').update(codeVerifier).digest('base64url'));
      url.searchParams.set('code_challenge_method', 'S256');
    }
    for (const [k, v] of Object.entries(client.spec.authorizeParams ?? {})) url.searchParams.set(k, v);
    return url.toString();
  }

  /** Client id / secret and endpoints: from the server env, or from the org's own fields (custom-oauth). */
  private oauthClient(def: ProviderDefinition, pending: { config: Record<string, string>; secrets: Record<string, string> } | null) {
    if (def.fields.length) {
      if (!pending) throw new BadRequestException({ message: 'Enter the OAuth client details first', code: 'INTEGRATION_INVALID_FIELDS' });
      const all = { ...pending.config, ...pending.secrets };
      return {
        clientId: all.clientId!,
        clientSecret: all.clientSecret!,
        scopes: (all.scopes ?? '').split(/[\s,]+/).filter(Boolean),
        spec: { authorizeUrl: all.authorizeUrl!, tokenUrl: all.tokenUrl! } satisfies OAuthSpec as OAuthSpec,
      };
    }
    const clientId = this.config.optional(clientEnvName(def.key, 'CLIENT_ID'));
    const clientSecret = this.config.optional(clientEnvName(def.key, 'CLIENT_SECRET'));
    if (!clientId || !clientSecret) {
      throw new BadRequestException({
        message: `${def.name} is not configured on this server. Set ${clientEnvName(def.key, 'CLIENT_ID')} and ${clientEnvName(def.key, 'CLIENT_SECRET')}.`,
        code: 'INTEGRATION_NOT_CONFIGURED',
      });
    }
    return { clientId, clientSecret, scopes: def.scopes, spec: def.oauth! };
  }

  private async tokenRequest(
    spec: OAuthSpec,
    client: { clientId: string; clientSecret: string },
    form: Record<string, string | undefined>,
  ): Promise<OAuthToken> {
    const headers: Record<string, string> = {};
    const body = { ...form };
    if (spec.basicAuth) {
      headers.Authorization = `Basic ${Buffer.from(`${client.clientId}:${client.clientSecret}`).toString('base64')}`;
    } else {
      body.client_id = client.clientId;
      body.client_secret = client.clientSecret;
    }
    const token = await postForm(spec.tokenUrl, body, headers);
    if (pick(token, 'ok') === false) {
      throw new IntegrationHttpError(`The provider rejected the request: ${pickText(token, 'error') ?? 'unknown error'}`, 400);
    }
    // Slack user tokens arrive nested under authed_user when no bot scopes were requested.
    const accessToken = pickText(token, 'access_token', 'authed_user.access_token');
    if (!accessToken) throw new IntegrationHttpError('The provider returned no access token', null);
    const expiresIn = Number(pick(token, 'expires_in'));
    return {
      raw: token,
      accessToken,
      refreshToken: pickText(token, 'refresh_token') ?? undefined,
      tokenType: pickText(token, 'token_type') ?? undefined,
      scope: pickText(token, 'scope'),
      expiresAt: Number.isFinite(expiresIn) && expiresIn > 0 ? new Date(Date.now() + expiresIn * 1000).toISOString() : null,
    };
  }

  private redirectUri(key: string) {
    return `${this.config.apiPublicUrl}/integrations/oauth/${key}/callback`;
  }

  /**
   * Validates submitted field values: required, format, URL scheme, unknown keys. Blank secret
   * fields keep the stored value; blank non-secret fields keep the stored config value.
   */
  private validateFields(
    def: ProviderDefinition,
    input: Record<string, unknown>,
    storedSecrets: Record<string, string>,
    storedConfig: Record<string, string>,
  ): { config: Record<string, string>; secrets: Record<string, string> } {
    const errors: Record<string, string> = {};
    const known = new Set(def.fields.map((f) => f.key));
    for (const k of Object.keys(input)) if (!known.has(k)) errors[k] = 'Unknown field';
    const config: Record<string, string> = {};
    const secrets: Record<string, string> = {};
    for (const f of def.fields) {
      const raw = input[f.key];
      if (raw !== undefined && raw !== null && typeof raw !== 'string') {
        errors[f.key] = `${f.label} must be text`;
        continue;
      }
      let value = (raw ?? '').trim();
      if (!value) value = (f.secret ? storedSecrets[f.key] : storedConfig[f.key]) ?? '';
      if (!value) {
        if (f.required) errors[f.key] = `${f.label} is required`;
        continue;
      }
      if (value.length > 4000) errors[f.key] = `${f.label} is too long`;
      else if (f.pattern && !f.pattern.test(value)) errors[f.key] = f.patternMessage ?? `${f.label} is not valid`;
      else if (f.type === 'url' && this.config.isProduction && !value.toLowerCase().startsWith('https://')) errors[f.key] = `${f.label} must use https://`;
      (f.secret ? secrets : config)[f.key] = value;
    }
    if (Object.keys(errors).length) {
      throw new BadRequestException({ message: 'Some fields are missing or invalid', code: 'INTEGRATION_INVALID_FIELDS', details: { fields: errors } });
    }
    return { config, secrets };
  }

  private async recordConnection(def: ProviderDefinition, before: IntegrationRow | null, after: IntegrationRow) {
    if (before) await this.audit.updated(MODULE, 'Integration', before, after, after.organizationId);
    else await this.audit.created(MODULE, 'Integration', after, after.organizationId);
    const type = before?.status === 'CONNECTED' ? 'integration.updated' : 'integration.connected';
    this.events.publish(type, after.organizationId, this.eventData(def, after), { target: { type: 'integration', id: after.id } });
    if (after.status === 'ERROR' && after.lastError) {
      this.events.publish('integration.error', after.organizationId, { ...this.eventData(def, after), error: after.lastError }, {
        actor: SYSTEM_ACTOR,
        target: { type: 'integration', id: after.id },
      });
    }
  }

  private eventData(def: ProviderDefinition, row: IntegrationRow) {
    return { id: row.id, provider: def.key, providerName: def.name, status: row.status, accountLabel: row.accountLabel ?? null };
  }

  private async requireConnected(organizationId: string, def: ProviderDefinition): Promise<IntegrationRow> {
    const row = await this.repo.find(organizationId, def.key);
    if (!row?.credentialsEnc) {
      throw new ConflictException({ message: `${def.name} is not connected`, code: 'INTEGRATION_NOT_CONNECTED' });
    }
    return row;
  }

  private provider(key: string): ProviderDefinition {
    const def = getProvider(key);
    if (!def) throw new NotFoundException({ message: `Unknown integration "${key}"`, code: 'INTEGRATION_NOT_FOUND' });
    return def;
  }

  private decrypt(envelope: string): StoredCredentials {
    const c = this.encryption.decryptJson<StoredCredentials>(envelope);
    return { fields: c.fields ?? {}, oauth: c.oauth };
  }

  private configOf(row: IntegrationRow): Record<string, string> {
    const c = row.config;
    if (!c || typeof c !== 'object' || Array.isArray(c)) return {};
    return Object.fromEntries(Object.entries(c).filter(([, v]) => typeof v === 'string')) as Record<string, string>;
  }

  private oauthConfigured(def: ProviderDefinition): boolean {
    if (def.authType !== 'oauth2' || def.fields.length) return true;
    return !!(this.config.optional(clientEnvName(def.key, 'CLIENT_ID')) && this.config.optional(clientEnvName(def.key, 'CLIENT_SECRET')));
  }

  private async viewOf(def: ProviderDefinition, row: IntegrationRow | null) {
    return this.view(def, row, await this.repo.users([row?.connectedById ?? null]));
  }

  private view(def: ProviderDefinition, row: IntegrationRow | null, users: Map<string, UserSummary>) {
    let hints: Record<string, string> = {};
    if (row?.credentialsEnc) {
      try {
        hints = Object.fromEntries(Object.entries(this.decrypt(row.credentialsEnc).fields).map(([k, v]) => [k, mask(v)]));
      } catch (err) {
        this.logger.error(`Cannot decrypt credentials of integration ${row.id}: ${(err as Error).message}`);
      }
    }
    return {
      key: def.key,
      name: def.name,
      category: def.category,
      description: def.description,
      authType: def.authType,
      fields: def.fields.map((f) => ({
        key: f.key,
        label: f.label,
        type: f.type,
        required: f.required,
        secret: f.secret,
        ...(f.placeholder ? { placeholder: f.placeholder } : {}),
        ...(f.help ? { help: f.help } : {}),
      })),
      scopes: def.scopes,
      docsUrl: def.docsUrl,
      brandColor: def.brandColor,
      oauthConfigured: this.oauthConfigured(def),
      supportsTest: !!def.check,
      connection: row
        ? {
            id: row.id,
            status: row.status,
            accountLabel: row.accountLabel ?? null,
            scopes: row.scopes,
            config: this.configOf(row),
            credentialHints: hints,
            connectedBy: row.connectedById ? (users.get(row.connectedById) ?? null) : null,
            connectedAt: row.connectedAt ?? null,
            tokenExpiresAt: row.tokenExpiresAt ?? null,
            lastCheckedAt: row.lastCheckedAt ?? null,
            lastError: row.lastError ?? null,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
          }
        : this.envConnection(def.key),
    };
  }

  private envConnection(key: string) {
    if (process.env.NODE_ENV === 'test') return null;
    const sid = this.config.get('TWILIO_ACCOUNT_SID')?.trim();
    const token = this.config.get('TWILIO_AUTH_TOKEN')?.trim();
    const smsFrom = this.config.get('TWILIO_SMS_FROM')?.trim() || null;
    const whatsappFrom = this.config.get('TWILIO_WHATSAPP_FROM')?.trim() || null;
    if (!sid || !token) return null;

    const now = new Date().toISOString();
    if (key === 'twilio') {
      return {
        id: 'env-twilio',
        status: 'CONNECTED' as const,
        accountLabel: smsFrom ? `Twilio (${smsFrom})` : mask(sid),
        scopes: [],
        config: { accountSid: mask(sid), ...(smsFrom ? { smsFrom } : {}), ...(whatsappFrom ? { whatsappFrom } : {}) },
        credentialHints: { accountSid: mask(sid), authToken: mask(token) },
        connectedBy: null,
        connectedAt: now,
        tokenExpiresAt: null,
        lastCheckedAt: now,
        lastError: null,
        createdAt: now,
        updatedAt: now,
      };
    }

    if (key === 'whatsapp' && whatsappFrom) {
      return {
        id: 'env-whatsapp-twilio',
        status: 'CONNECTED' as const,
        accountLabel: `Twilio WhatsApp (${whatsappFrom})`,
        scopes: ['whatsapp_business_messaging'],
        config: { provider: 'Twilio', whatsappFrom },
        credentialHints: { accountSid: mask(sid), authToken: mask(token) },
        connectedBy: null,
        connectedAt: now,
        tokenExpiresAt: null,
        lastCheckedAt: now,
        lastError: null,
        createdAt: now,
        updatedAt: now,
      };
    }

    return null;
  }
}
