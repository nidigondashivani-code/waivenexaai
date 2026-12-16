import { Injectable } from '@nestjs/common';
import { EncryptionService } from '../../common/security/encryption.service.js';
import { AuditService } from '../../foundation/audit/audit.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { ProviderApiKeyDto, RegisterProviderDto, TestProviderDto, UpdateProviderDto } from '../dto/provider.dto.js';
import { voiceError } from '../exceptions/voice-http.exception.js';
import { toVoiceHttpException } from '../exceptions/voice-http.exception.js';
import type { ProviderDefinition } from '../interfaces/voice-provider.interface.js';
import { keyFromDb, keyToDb, providerView, type ProviderRow, type ProviderView } from '../utils/views.js';
import { VoiceLibraryService } from './voice-library.service.js';
import { VoiceProviderManager } from './voice-provider-manager.service.js';
import { VoiceUsageService } from './voice-usage.service.js';

const MODULE = 'voice';
const STT_MODELS: Record<string, string[]> = { elevenlabs: ['scribe_v1', 'scribe_v1_experimental'] };

/** Audit snapshot of a provider: configuration only, never the key. */
const snapshot = (p: ProviderRow) => ({
  key: keyFromDb(p.key),
  status: p.status,
  enabled: p.enabled,
  isDefault: p.isDefault,
  apiKeyLast4: p.apiKeyLast4,
  baseUrl: p.baseUrl,
  region: p.region,
  model: p.model,
  streamingModel: p.streamingModel,
  sttModel: p.sttModel,
  outputFormat: p.outputFormat,
  timeoutMs: p.timeoutMs,
  costPer1kChars: Number(p.costPer1kChars),
  costPerSttMinute: Number(p.costPerSttMinute),
});

/**
 * Registered voice providers of an organization: catalog, registration, configuration, API keys
 * (encrypted at rest, tested on save), connection tests, health, enable / disable / default, voice
 * sync and removal. Every change is audited without secrets.
 */
@Injectable()
export class VoiceProvidersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly manager: VoiceProviderManager,
    private readonly library: VoiceLibraryService,
    private readonly usage: VoiceUsageService,
    private readonly encryption: EncryptionService,
    private readonly audit: AuditService,
  ) {}

  private async views(rows: ProviderRow[]): Promise<ProviderView[]> {
    const ids = rows.map(row => row.id);
    const [usage, counts] = await Promise.all([
      this.usage.providerUsage(ids),
      this.prisma.voice.groupBy({ by: ['providerId'], where: { providerId: { in: ids } }, _count: { _all: true } }),
    ]);
    const totals = new Map(counts.map(row => [row.providerId, row._count._all]));
    return rows.map(row => providerView(row, this.manager.definition(row.key), {
      usage: usage.get(row.id)!, voiceCount: totals.get(row.id) ?? 0, keySource: this.manager.keySource(row),
    }));
  }

  async view(row: ProviderRow): Promise<ProviderView> {
    return (await this.views([row]))[0]!;
  }

  async list(organizationId: string) {
    const rows = await this.manager.ensureProviders(organizationId);
    const registered = new Set(rows.map((r) => keyFromDb(r.key)));
    return {
      items: await this.views(rows),
      catalog: this.manager.catalog().map((d) => ({
        key: d.key,
        name: d.name,
        description: d.description,
        capabilities: d.capabilities,
        available: d.available,
        docsUrl: d.docsUrl,
        defaultBaseUrl: d.defaultBaseUrl,
        defaultModel: d.defaultModel,
        models: d.models,
        outputFormats: d.outputFormats,
        registered: registered.has(d.key),
      })),
    };
  }

  /** Every provider's health: the last known state, or live checks with `live`. */
  async status(organizationId: string, live: boolean) {
    const rows = await this.manager.ensureProviders(organizationId);
    const items = [];
    for (const row of rows) {
      const r = live ? (await this.manager.checkHealth(row)).row : row;
      const v = await this.view(r);
      items.push({ id: v.id, key: v.key, name: v.name, status: v.status, mode: v.mode, enabled: v.enabled, isDefault: v.isDefault, apiKeySource: v.apiKeySource, health: v.health });
    }
    const healthy = items.filter((i) => i.enabled && i.health.status === 'healthy').length;
    return { checkedAt: new Date().toISOString(), overall: healthy ? 'healthy' : items.some((i) => i.health.status === 'degraded') ? 'degraded' : 'down', items };
  }

  async get(organizationId: string, id: string) {
    return this.view(await this.manager.findByIdOrKey(organizationId, id));
  }

  async register(organizationId: string, dto: RegisterProviderDto) {
    const def = this.manager.definition(dto.key);
    if (!def) throw voiceError(400, 'VOICE_PROVIDER_UNKNOWN', `Unknown voice provider "${dto.key}".`);
    if (!this.manager.isAvailable(dto.key)) throw voiceError(501, 'VOICE_PROVIDER_UNAVAILABLE', `${def.name} is not available yet.`);
    const exists = await this.prisma.voiceProvider.findFirst({ where: { organizationId, key: keyToDb(dto.key) } });
    if (exists) throw voiceError(409, 'VOICE_PROVIDER_EXISTS', `${def.name} is already registered.`);
    const isFirst = (await this.prisma.voiceProvider.count({ where: { organizationId } })) === 0;
    let row = await this.manager.createRow(organizationId, dto.key, {
      isDefault: isFirst,
      baseUrl: dto.baseUrl ? this.checkBaseUrl(def, dto.baseUrl) : undefined,
      region: dto.region ?? null,
      model: dto.model ? this.checkModel(def, 'model', dto.model) : undefined,
    });
    await this.audit.record('CREATE', { module: MODULE, entityType: 'VoiceProvider', entityId: row.id, after: snapshot(row), organizationId });
    if (dto.apiKey) return (await this.putKey(organizationId, row.id, { apiKey: dto.apiKey })).provider;
    if (this.manager.hasCredentials(row)) row = (await this.manager.testConnection(row)).row;
    return this.view(row);
  }

  async update(organizationId: string, id: string, dto: UpdateProviderDto) {
    const before = await this.manager.findRow(organizationId, id);
    const def = this.requireDefinition(before);
    const data: Record<string, unknown> = {};
    if (dto.baseUrl !== undefined) data.baseUrl = dto.baseUrl.trim() ? this.checkBaseUrl(def, dto.baseUrl) : def.defaultBaseUrl;
    if (dto.region !== undefined) data.region = dto.region?.trim() || null;
    if (dto.model !== undefined) data.model = this.checkModel(def, 'model', dto.model);
    if (dto.streamingModel !== undefined) data.streamingModel = this.checkModel(def, 'streamingModel', dto.streamingModel);
    if (dto.sttModel !== undefined) {
      const known = STT_MODELS[def.key] ?? [];
      if (known.length && !known.includes(dto.sttModel)) throw voiceError(400, 'VALIDATION_FAILED', `Unknown ${def.name} speech-to-text model "${dto.sttModel}".`, { fields: { sttModel: ['Unknown model'] } });
      data.sttModel = dto.sttModel;
    }
    if (dto.outputFormat !== undefined) {
      if (def.outputFormats.length && !def.outputFormats.includes(dto.outputFormat)) {
        throw voiceError(400, 'VALIDATION_FAILED', `Unsupported output format "${dto.outputFormat}".`, { fields: { outputFormat: ['Unsupported format'] } });
      }
      data.outputFormat = dto.outputFormat;
    }
    if (dto.timeoutMs !== undefined) data.timeoutMs = dto.timeoutMs;
    if (dto.costPer1kChars !== undefined) data.costPer1kChars = Math.round(dto.costPer1kChars * 10_000) / 10_000;
    if (dto.costPerSttMinute !== undefined) data.costPerSttMinute = Math.round(dto.costPerSttMinute * 10_000) / 10_000;
    const after = await this.prisma.voiceProvider.update({ where: { id: before.id }, data });
    if (data.baseUrl !== undefined) await this.library.invalidate(after.id);
    await this.audit.record('UPDATE', { module: MODULE, entityType: 'VoiceProvider', entityId: after.id, before: snapshot(before), after: snapshot(after), organizationId });
    return this.view(after);
  }

  /** Stores (or rotates) the API key encrypted, then tests it. A failed test keeps the key for a retry. */
  async putKey(organizationId: string, id: string, dto: ProviderApiKeyDto) {
    const before = await this.manager.findRow(organizationId, id);
    const def = this.requireDefinition(before);
    const apiKey = dto.apiKey.trim();
    const warning = def.apiKeyHint && !apiKey.startsWith(def.apiKeyHint) ? `${def.name} keys usually start with "${def.apiKeyHint}". We saved it anyway; check the connection result.` : null;
    const stored = await this.prisma.voiceProvider.update({
      where: { id: before.id },
      data: { apiKeyEncrypted: this.encryption.encrypt(apiKey), apiKeyLast4: apiKey.slice(-4), apiKeyUpdatedAt: new Date(), status: before.enabled ? 'DEMO' : 'DISABLED' },
    });
    await this.library.invalidate(stored.id);
    const { result, row } = await this.manager.testConnection(stored);
    await this.audit.record('UPDATE', { module: MODULE, entityType: 'VoiceProvider', entityId: row.id, before: snapshot(before), after: snapshot(row), organizationId });
    // A working key brings the provider's voices into the library right away.
    if (result.ok && row.capabilities.includes('voice_library')) await this.library.sync(row).catch(() => undefined);
    return { provider: await this.view(await this.manager.findRow(organizationId, row.id)), test: result, warning };
  }

  async deleteKey(organizationId: string, id: string) {
    const before = await this.manager.findRow(organizationId, id);
    const after = await this.prisma.voiceProvider.update({
      where: { id: before.id },
      data: { apiKeyEncrypted: null, apiKeyLast4: null, apiKeyUpdatedAt: new Date(), status: before.enabled ? 'DEMO' : 'DISABLED', healthStatus: 'unknown', healthMessage: null, latencyMs: null },
    });
    await this.library.invalidate(after.id);
    await this.audit.record('UPDATE', { module: MODULE, entityType: 'VoiceProvider', entityId: after.id, before: snapshot(before), after: snapshot(after), organizationId });
    return this.view(after);
  }

  async test(organizationId: string, idOrKey: string | undefined, dto?: TestProviderDto) {
    const row = idOrKey ? await this.manager.findByIdOrKey(organizationId, idOrKey) : await this.manager.defaultRow(organizationId);
    if (!this.manager.isAvailable(row.key)) throw voiceError(501, 'VOICE_PROVIDER_UNAVAILABLE', `${row.name} is not available yet.`);
    try {
      if (dto?.apiKey) {
        // A candidate key is tested without saving it or changing the provider's status.
        const result = await (await this.manager.adapter(row, dto.apiKey)).testConnection();
        return { ...result, provider: { id: row.id, key: keyFromDb(row.key), name: row.name }, checkedAt: new Date().toISOString(), saved: false };
      }
      const { result } = await this.manager.testConnection(row);
      return { ...result, provider: { id: row.id, key: keyFromDb(row.key), name: row.name } };
    } catch (e) {
      throw toVoiceHttpException(e);
    }
  }

  async health(organizationId: string, id: string) {
    const { health } = await this.manager.checkHealth(await this.manager.findRow(organizationId, id));
    return health;
  }

  async setEnabled(organizationId: string, id: string, enabled: boolean) {
    const before = await this.manager.findRow(organizationId, id);
    if (!enabled && before.isDefault) {
      const others = await this.prisma.voiceProvider.count({ where: { organizationId, enabled: true, id: { not: before.id } } });
      if (!others) throw voiceError(409, 'VOICE_PROVIDER_LAST_ENABLED', 'Enable another provider before disabling the default one.');
    }
    const status = !enabled ? 'DISABLED' : this.manager.hasCredentials(before) ? (before.healthStatus === 'down' ? 'ERROR' : 'CONNECTED') : 'DEMO';
    let after = await this.prisma.voiceProvider.update({ where: { id: before.id }, data: { enabled, status } });
    if (!enabled && before.isDefault) {
      const next = await this.prisma.voiceProvider.findFirst({ where: { organizationId, enabled: true }, orderBy: { createdAt: 'asc' } });
      if (next) await this.prisma.voiceProvider.update({ where: { id: next.id }, data: { isDefault: true } });
      after = await this.prisma.voiceProvider.update({ where: { id: after.id }, data: { isDefault: false } });
    }
    await this.audit.record('UPDATE', { module: MODULE, entityType: 'VoiceProvider', entityId: after.id, before: snapshot(before), after: snapshot(after), organizationId });
    return this.view(after);
  }

  async makeDefault(organizationId: string, id: string) {
    const before = await this.manager.findRow(organizationId, id);
    if (!before.enabled) throw voiceError(409, 'VOICE_PROVIDER_DISABLED', 'Enable the provider before making it the default.');
    await this.prisma.voiceProvider.updateMany({ where: { organizationId, isDefault: true, id: { not: before.id } }, data: { isDefault: false } });
    const after = await this.prisma.voiceProvider.update({ where: { id: before.id }, data: { isDefault: true } });
    await this.audit.record('UPDATE', { module: MODULE, entityType: 'VoiceProvider', entityId: after.id, before: snapshot(before), after: snapshot(after), organizationId });
    return this.view(after);
  }

  async sync(organizationId: string, id: string) {
    const row = await this.manager.findRow(organizationId, id);
    if (!row.capabilities.includes('voice_library')) throw voiceError(400, 'VOICE_PROVIDER_NO_LIBRARY', `${row.name} has no voice library.`);
    if (!this.manager.hasCredentials(row)) throw voiceError(424, 'VOICE_PROVIDER_NOT_CONFIGURED', `Add a ${row.name} API key to sync its voices.`);
    try {
      const result = await this.library.sync(row, { fresh: true });
      return { provider: await this.view(await this.manager.findRow(organizationId, id)), ...result };
    } catch (e) {
      throw toVoiceHttpException(e);
    }
  }

  async remove(organizationId: string, id: string) {
    const row = await this.manager.findRow(organizationId, id);
    const profiles = await this.prisma.voiceProfile.count({ where: { organizationId, voice: { providerId: row.id } } });
    if (profiles) throw voiceError(409, 'VOICE_PROVIDER_IN_USE', `${profiles} voice profile${profiles === 1 ? ' uses' : 's use'} ${row.name} voices. Move them to another voice first.`);
    await this.prisma.voiceProvider.delete({ where: { id: row.id } });
    await this.library.invalidate(row.id);
    if (row.isDefault) {
      const next = await this.prisma.voiceProvider.findFirst({ where: { organizationId, enabled: true }, orderBy: { createdAt: 'asc' } });
      if (next) await this.prisma.voiceProvider.update({ where: { id: next.id }, data: { isDefault: true } });
    }
    await this.audit.record('DELETE', { module: MODULE, entityType: 'VoiceProvider', entityId: row.id, before: snapshot(row), organizationId });
    return { success: true };
  }

  /* ----------------------------------------------------------- validation */

  private requireDefinition(row: ProviderRow): ProviderDefinition {
    const def = this.manager.definition(row.key);
    if (!def) throw voiceError(400, 'VOICE_PROVIDER_UNKNOWN', `Unknown voice provider "${row.key}".`);
    return def;
  }

  /** Base URLs must be https hosts of the provider itself, so a stored key can never be sent elsewhere. */
  private checkBaseUrl(def: ProviderDefinition, raw: string): string {
    let url: URL;
    try {
      url = new URL(raw.trim());
    } catch {
      throw voiceError(400, 'VALIDATION_FAILED', `Enter a valid URL, e.g. ${def.defaultBaseUrl}`, { fields: { baseUrl: ['Invalid URL'] } });
    }
    if (url.protocol !== 'https:' || (def.allowedHosts && !def.allowedHosts.test(url.hostname))) {
      throw voiceError(400, 'VALIDATION_FAILED', `The base URL must be an https ${def.name} API host.`, { fields: { baseUrl: ['Not an allowed host'] } });
    }
    return url.origin;
  }

  private checkModel(def: ProviderDefinition, field: string, model: string): string {
    if (def.models.length && !def.models.some((m) => m.id === model)) {
      throw voiceError(400, 'VALIDATION_FAILED', `Unknown ${def.name} model "${model}".`, { fields: { [field]: ['Unknown model'] } });
    }
    return model;
  }
}
