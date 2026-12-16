import { Injectable, Logger } from '@nestjs/common';
import { EncryptionService } from '../../common/security/encryption.service.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { voiceError } from '../exceptions/voice-http.exception.js';
import { asVoiceProviderError, VoiceProviderError } from '../exceptions/voice-provider.error.js';
import type { ProviderConnectionResult, ProviderDefinition, ProviderHealthResult, VoiceProvider, VoiceProviderKey } from '../interfaces/voice-provider.interface.js';
import { mockElevenLabsForDevelopment, TEST_KEY, type FakeElevenLabs } from '../elevenlabs/elevenlabs.mock.js';
import { VoiceProviderRegistry } from '../providers/voice-provider.registry.js';
import { withRetry } from '../utils/retry.js';
import { keyFromDb, keyToDb, type KeySource, type ProviderRow } from '../utils/views.js';

/** The provider every new organization starts with. */
const DEFAULT_PROVIDER: VoiceProviderKey = 'elevenlabs';

export interface ExecuteOptions {
  /** Retry transient failures (default true) */
  retry?: boolean;
  signal?: AbortSignal;
  /** For logs */
  organizationId?: string;
}

export interface ExecuteResult<T> {
  value: T;
  retries: number;
  /** Wall time of the whole operation, retries included */
  elapsedMs: number;
}

export interface ProviderHealthView extends ProviderHealthResult {
  checkedAt: string;
}

/**
 * The Voice Provider Manager: the only path from the Voice Platform to a VoiceProvider adapter.
 * Resolves an organization's provider row, its credentials (the organization's encrypted key, else
 * the platform key from the environment), builds the adapter through the registry and runs calls
 * with retries, latency logging and error normalization. It records provider health and status.
 */
@Injectable()
export class VoiceProviderManager {
  private readonly logger = new Logger('VoiceProvider');

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: VoiceProviderRegistry,
    private readonly encryption: EncryptionService,
    private readonly config: AppConfigService,
  ) {
    if (config.get('ELEVENLABS_MOCK')) {
      this.elevenLabsMock = mockElevenLabsForDevelopment(config.get('ELEVENLABS_MOCK_LATENCY_MS'));
      this.logger.warn('ELEVENLABS_MOCK is on: ElevenLabs requests are answered in-process with silent audio; nothing is sent to ElevenLabs.');
    }
  }

  /** Development mock (ELEVENLABS_MOCK): every ElevenLabs request is answered here, never on the network. */
  private readonly elevenLabsMock: FakeElevenLabs | null = null;

  /* ------------------------------------------------------------------ rows */

  definition(key: string): ProviderDefinition | null {
    return this.registry.definition(key.toLowerCase());
  }

  catalog() {
    return this.registry.catalog();
  }

  isAvailable(key: string) {
    return this.registry.has(key.toLowerCase());
  }

  /** The organization's providers; registers the default provider for organizations that have none. */
  async ensureProviders(organizationId: string): Promise<ProviderRow[]> {
    const rows = await this.prisma.voiceProvider.findMany({ where: { organizationId }, orderBy: { createdAt: 'asc' } });
    if (rows.length) return rows;
    try {
      return [await this.createRow(organizationId, DEFAULT_PROVIDER, { isDefault: true })];
    } catch {
      // A concurrent request created it first.
      return this.prisma.voiceProvider.findMany({ where: { organizationId }, orderBy: { createdAt: 'asc' } });
    }
  }

  /** New provider row with the definition's defaults. Status follows the credentials available. */
  createRow(organizationId: string, key: VoiceProviderKey, extra: { isDefault?: boolean; baseUrl?: string; region?: string | null; model?: string } = {}) {
    const def = this.definition(key);
    if (!def) throw voiceError(400, 'VOICE_PROVIDER_UNKNOWN', `Unknown voice provider "${key}".`);
    const envKey = this.envKey(def);
    return this.prisma.voiceProvider.create({
      data: {
        organizationId,
        key: keyToDb(key),
        name: def.name,
        status: 'DEMO',
        enabled: true,
        isDefault: extra.isDefault ?? false,
        baseUrl: extra.baseUrl ?? this.envBaseUrl(def) ?? def.defaultBaseUrl,
        region: extra.region ?? null,
        model: extra.model ?? def.defaultModel,
        streamingModel: def.defaultStreamingModel,
        sttModel: def.defaultSttModel,
        outputFormat: def.defaultOutputFormat,
        timeoutMs: this.config.get('VOICE_PROVIDER_TIMEOUT_MS'),
        capabilities: [...def.capabilities],
        costPer1kChars: def.costPer1kChars,
        costPerSttMinute: def.costPerSttMinute,
        healthStatus: 'unknown',
        healthMessage: envKey ? 'Using the platform API key. Run a connection test to verify it.' : null,
      },
    });
  }

  async findRow(organizationId: string, id: string): Promise<ProviderRow> {
    const row = await this.prisma.voiceProvider.findFirst({ where: { id, organizationId } });
    if (!row) throw voiceError(404, 'VOICE_PROVIDER_NOT_FOUND', 'Voice provider not found.');
    return row;
  }

  /** Provider by id or by key ("elevenlabs"). */
  async findByIdOrKey(organizationId: string, idOrKey: string): Promise<ProviderRow> {
    await this.ensureProviders(organizationId);
    const isKey = /^[a-z]+$/.test(idOrKey);
    const row = isKey
      ? await this.prisma.voiceProvider.findFirst({ where: { organizationId, key: keyToDb(idOrKey as VoiceProviderKey) } })
      : await this.prisma.voiceProvider.findFirst({ where: { organizationId, id: idOrKey } });
    if (!row) throw voiceError(404, 'VOICE_PROVIDER_NOT_FOUND', 'Voice provider not found.');
    return row;
  }

  /** The default enabled provider (else the first enabled one). */
  async defaultRow(organizationId: string): Promise<ProviderRow> {
    const rows = (await this.ensureProviders(organizationId)).filter((r) => r.enabled);
    const row = rows.find((r) => r.isDefault) ?? rows[0];
    if (!row) throw voiceError(409, 'VOICE_PROVIDER_DISABLED', 'Every voice provider is disabled. Enable one in Voice › Providers.');
    return row;
  }

  /* ----------------------------------------------------------- credentials */

  private envKey(def: ProviderDefinition | null): string | null {
    if (!def?.envKey) return null;
    const value = def.envKey === 'ELEVENLABS_API_KEY' ? this.config.get('ELEVENLABS_API_KEY') : process.env[def.envKey];
    // In mock mode the provider is live without a key; whatever key is used only reaches the mock.
    if (!value?.trim() && def.key === 'elevenlabs' && this.elevenLabsMock) return TEST_KEY;
    return value?.trim() || null;
  }

  private envBaseUrl(def: ProviderDefinition): string | null {
    return def.key === 'elevenlabs' ? (this.config.get('ELEVENLABS_BASE_URL')?.replace(/\/+$/, '') ?? null) : null;
  }

  /** The key a provider row uses: its own (decrypted) or the platform key. Never logged or returned. */
  private credentials(row: ProviderRow): { apiKey: string | null; source: KeySource } {
    if (row.apiKeyEncrypted) {
      try {
        return { apiKey: this.encryption.decrypt(row.apiKeyEncrypted), source: 'organization' };
      } catch {
        this.logger.error(`Stored API key of provider ${row.id} cannot be decrypted (DATA_ENCRYPTION_KEY changed?)`);
        return { apiKey: null, source: null };
      }
    }
    const env = this.envKey(this.definition(row.key));
    return env ? { apiKey: env, source: 'environment' } : { apiKey: null, source: null };
  }

  keySource(row: ProviderRow): KeySource {
    return row.apiKeyEncrypted ? 'organization' : this.envKey(this.definition(row.key)) ? 'environment' : null;
  }

  hasCredentials(row: ProviderRow): boolean {
    return this.keySource(row) !== null;
  }

  /** Is the row usable for live calls right now (enabled, adapter available, credentials present)? */
  isLive(row: ProviderRow): boolean {
    return row.enabled && this.isAvailable(row.key) && this.hasCredentials(row) && row.status !== 'ERROR';
  }

  /* ---------------------------------------------------------------- adapters */

  /** An initialized adapter for the row (with explicit credentials, e.g. a key being tested). */
  async adapter(row: ProviderRow, apiKeyOverride?: string): Promise<VoiceProvider> {
    if (!row.enabled) throw voiceError(409, 'VOICE_PROVIDER_DISABLED', `${row.name} is disabled. Enable it in Voice › Providers.`);
    const apiKey = apiKeyOverride ?? this.credentials(row).apiKey;
    if (!apiKey) throw new VoiceProviderError('MISSING_CREDENTIALS', `Add a ${row.name} API key to use live voices.`, 424);
    return this.registry.create(keyFromDb(row.key), {
      apiKey,
      baseUrl: row.baseUrl || undefined,
      region: row.region,
      model: row.model,
      streamingModel: row.streamingModel,
      sttModel: row.sttModel,
      outputFormat: row.outputFormat,
      timeoutMs: row.timeoutMs || this.config.get('VOICE_PROVIDER_TIMEOUT_MS'),
      ...(this.elevenLabsMock && keyFromDb(row.key) === 'elevenlabs' ? { fetch: this.elevenLabsMock.fetch as typeof fetch } : {}),
    });
  }

  /**
   * Runs `fn` against the row's adapter: retries transient failures, logs latency and failures, and
   * marks the provider ERROR when the vendor rejects its credentials.
   */
  async execute<T>(row: ProviderRow, operation: string, fn: (provider: VoiceProvider, attempt: number) => Promise<T>, opts: ExecuteOptions = {}): Promise<ExecuteResult<T>> {
    const started = Date.now();
    const provider = await this.adapter(row);
    const tag = `${operation} ${keyFromDb(row.key)} org=${row.organizationId}`;
    try {
      const { value, retries } = await withRetry((attempt) => fn(provider, attempt), {
        retries: opts.retry === false ? 0 : this.config.get('VOICE_PROVIDER_MAX_RETRIES'),
        signal: opts.signal,
        onRetry: (err, attempt, delay) => this.logger.warn(`${tag} retry ${attempt} in ${delay} ms after ${err.code}${err.providerStatus ? ` (${err.providerStatus})` : ''}`),
      });
      const elapsedMs = Date.now() - started;
      this.logger.log(`${tag} ok ${elapsedMs} ms${retries ? ` after ${retries} retr${retries === 1 ? 'y' : 'ies'}` : ''}`);
      return { value, retries, elapsedMs };
    } catch (e) {
      const err = asVoiceProviderError(e);
      const elapsedMs = Date.now() - started;
      if (err.code === 'CANCELLED') this.logger.log(`${tag} cancelled after ${elapsedMs} ms`);
      else this.logger.warn(`${tag} failed ${err.code}${err.providerStatus ? ` (${err.providerStatus})` : ''} after ${elapsedMs} ms: ${err.message}`);
      if (err.code === 'INVALID_CREDENTIALS') await this.markCredentialsRejected(row, err.message);
      throw err;
    }
  }

  private async markCredentialsRejected(row: ProviderRow, message: string) {
    await this.prisma.voiceProvider
      .update({ where: { id: row.id }, data: { status: 'ERROR', healthStatus: 'down', healthMessage: message, lastHealthCheckAt: new Date() } })
      .catch(() => undefined);
  }

  /* ---------------------------------------------------------------- health */

  /** Live connection test; updates the row's status (CONNECTED / ERROR) and health. Never throws on provider errors. */
  async testConnection(row: ProviderRow, apiKeyOverride?: string): Promise<{ result: ProviderConnectionResult & { checkedAt: string }; row: ProviderRow }> {
    const checkedAt = new Date();
    if (!apiKeyOverride && !this.hasCredentials(row)) {
      return { result: { ok: false, message: 'No API key configured: the provider runs in demo mode.', latencyMs: null, account: null, checkedAt: checkedAt.toISOString() }, row };
    }
    let result: ProviderConnectionResult;
    try {
      result = await (await this.adapter(row, apiKeyOverride)).testConnection();
    } catch (e) {
      const err = asVoiceProviderError(e);
      result = { ok: false, message: err.message, latencyMs: null, account: null, errorCode: err.code };
    }
    this.logger.log(`test ${keyFromDb(row.key)} org=${row.organizationId} ${result.ok ? 'ok' : `failed ${result.errorCode ?? ''}`} ${result.latencyMs ?? '-'} ms`);
    const updated = await this.prisma.voiceProvider.update({
      where: { id: row.id },
      data: {
        status: !row.enabled ? 'DISABLED' : result.ok ? 'CONNECTED' : 'ERROR',
        healthStatus: result.ok ? 'healthy' : 'down',
        healthMessage: result.message,
        latencyMs: result.latencyMs,
        lastHealthCheckAt: checkedAt,
      },
    });
    return { result: { ...result, checkedAt: checkedAt.toISOString() }, row: updated };
  }

  /** Health with latency and quota; updates the row. */
  async checkHealth(row: ProviderRow): Promise<{ health: ProviderHealthView; row: ProviderRow }> {
    const checkedAt = new Date();
    let health: ProviderHealthResult;
    if (!row.enabled) health = { status: 'down', message: `${row.name} is disabled.`, latencyMs: null, quota: null };
    else if (!this.isAvailable(row.key)) health = { status: 'down', message: `${row.name} is not available yet.`, latencyMs: null, quota: null };
    else if (!this.hasCredentials(row)) health = { status: 'down', message: 'No API key configured: the provider runs in demo mode.', latencyMs: null, quota: null };
    else {
      try {
        health = await (await this.adapter(row)).healthCheck();
      } catch (e) {
        health = { status: 'down', message: asVoiceProviderError(e).message, latencyMs: null, quota: null };
      }
    }
    const updated = await this.prisma.voiceProvider.update({
      where: { id: row.id },
      data: {
        healthStatus: health.status,
        healthMessage: health.message,
        latencyMs: health.latencyMs,
        lastHealthCheckAt: checkedAt,
        // A healthy check with credentials proves the key works.
        ...(row.enabled && health.status !== 'down' && this.hasCredentials(row) ? { status: 'CONNECTED' as const } : {}),
      },
    });
    return { health: { ...health, checkedAt: checkedAt.toISOString() }, row: updated };
  }
}
