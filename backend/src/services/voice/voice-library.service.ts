import { Logger } from '#app/logs/logger.js';
import { CacheService } from '#app/services/cache/cache.service.js';
import { AppConfigService } from '#app/config/app-config.service.js';
import type { Prisma } from '#app/prisma/generated/prisma/client.js';
import type { LibraryQueryDto } from '#app/dto/voice/library.dto.js';
import { voiceError } from '#app/services/voice/exceptions/voice-http.exception.js';
import type { ProviderVoice } from '#app/interfaces/voice/voice-provider.interface.js';
import { keyFromDb, upper, voiceView, type ProviderRow, type VoiceRow } from '#app/helpers/voice/views.js';
import { VoiceLibraryRepository } from '#app/repositories/voice/voice-library.repository.js';
import { toVoiceHttpException } from '#app/services/voice/exceptions/voice-http.exception.js';
import { VoiceProviderManager } from './voice-provider-manager.service.js';

/** Most voices one sync reads from a provider (10 pages of 100). */
const MAX_SYNC_VOICES = 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SyncResult {
  added: number;
  updated: number;
  removed: number;
  total: number;
}

/**
 * The voice library: provider voices persisted with their metadata (voices table) so search, filters
 * and pagination run in the database. The table is the cache: it is refreshed from the provider when
 * older than VOICE_LIBRARY_CACHE_TTL_SECONDS or on demand, and the provider's voice list itself is
 * cached in Redis so replicas share one fetch.
 */
export class VoiceLibraryService {
  private readonly logger = new Logger('VoiceLibrary');

  constructor(
    private readonly voices: VoiceLibraryRepository,
    private readonly manager: VoiceProviderManager,
    private readonly cache: CacheService,
    private readonly config: AppConfigService,
  ) {}

  private get ttl() {
    return this.config.get('VOICE_LIBRARY_CACHE_TTL_SECONDS');
  }

  /* -------------------------------------------------------------------- sync */

  /** All of a provider's voices (cached unless `fresh`). */
  private async remoteVoices(row: ProviderRow, fresh: boolean): Promise<ProviderVoice[]> {
    const key = `voice:remote:${row.id}`;
    if (fresh) await this.cache.del(key);
    const load = async () => {
      const voices: ProviderVoice[] = [];
      let cursor: string | null = null;
      do {
        const { value: page } = await this.manager.execute(row, 'voices.list', (p) => p.listVoices({ pageSize: 100, cursor }));
        voices.push(...page.voices);
        cursor = page.nextCursor;
      } while (cursor && voices.length < MAX_SYNC_VOICES);
      return voices;
    };
    return this.ttl > 0 ? this.cache.wrap(key, this.ttl, load) : load();
  }

  /** Upserts the provider's voices into the library and removes synced voices the provider no longer has. */
  async sync(row: ProviderRow, opts: { fresh?: boolean } = {}): Promise<SyncResult> {
    const remote = await this.remoteVoices(row, opts.fresh ?? true);
    const existing = await this.voices.listByProvider(row.id);
    const byId = new Map(existing.map((v) => [v.providerVoiceId, v]));
    const seen = new Set<string>();
    let added = 0;
    let updated = 0;
    for (const rv of remote) {
      if (!rv?.providerVoiceId || seen.has(rv.providerVoiceId)) continue;
      seen.add(rv.providerVoiceId);
      const attrs = {
        name: rv.name,
        description: rv.description,
        language: rv.language || 'en-US',
        languages: rv.languages.length ? rv.languages : [rv.language || 'en-US'],
        gender: upper<VoiceRow['gender']>(rv.gender),
        age: upper<VoiceRow['age']>(rv.age),
        accent: rv.accent,
        emotions: rv.emotions,
        speakingStyle: rv.speakingStyle,
        category: upper<VoiceRow['category']>(rv.category),
        quality: upper<VoiceRow['quality']>(rv.quality),
        tags: rv.tags,
        labels: rv.labels as Prisma.InputJsonValue,
        previewUrl: rv.previewUrl,
        synced: true,
      };
      const current = byId.get(rv.providerVoiceId);
      if (current) {
        await this.voices.update(current.id, attrs);
        updated++;
      } else {
        await this.voices.create({ organizationId: row.organizationId, providerId: row.id, providerVoiceId: rv.providerVoiceId, previewText: `Hi, I'm ${rv.name}. This is how I sound.`, ...attrs });
        added++;
      }
    }
    // Synced voices the provider no longer has go, unless a profile still uses them (they are kept, unsynced).
    const stale = existing.filter((v) => v.synced && !seen.has(v.providerVoiceId));
    let removed = 0;
    for (const v of stale) {
      const inUse = await this.voices.countProfilesUsingVoice(v.id);
      if (inUse) await this.voices.update(v.id, { synced: false });
      else {
        await this.voices.delete(v.id);
        removed++;
      }
    }
    await this.voices.markProviderSynced(row.id, new Date());
    const total = await this.voices.countSynced(row.id);
    this.logger.log(`sync ${keyFromDb(row.key)} org=${row.organizationId}: +${added} ~${updated} -${removed} = ${total}`);
    return { added, updated, removed, total };
  }

  /** Re-syncs live providers whose library is older than the cache TTL. Failures keep the cached library. */
  private async refreshStale(organizationId: string) {
    const rows = await this.manager.ensureProviders(organizationId);
    const cutoff = Date.now() - this.ttl * 1000;
    for (const row of rows) {
      if (!this.manager.isLive(row) || !row.capabilities.includes('voice_library')) continue;
      if (row.lastSyncedAt && (this.ttl === 0 || new Date(row.lastSyncedAt).getTime() > cutoff)) continue;
      try {
        await this.sync(row, { fresh: false });
      } catch (e) {
        this.logger.warn(`Library refresh of ${row.name} failed: ${(e as Error).message}`);
      }
    }
  }

  /** Re-syncs every live provider with a voice library, bypassing the cache; one result per provider. */
  async refreshAll(organizationId: string) {
    const results = [];
    for (const row of await this.manager.ensureProviders(organizationId)) {
      if (!this.manager.isLive(row) || !row.capabilities.includes('voice_library')) continue;
      try {
        results.push({ providerId: row.id, provider: row.name, ok: true, ...(await this.sync(row, { fresh: true })) });
      } catch (e) {
        results.push({ providerId: row.id, provider: row.name, ok: false, error: toVoiceHttpException(e).message });
      }
    }
    return { items: results };
  }

  /* ------------------------------------------------------------------- reads */

  async list(organizationId: string, userId: string | null, q: LibraryQueryDto) {
    if (q.refresh) {
      for (const row of await this.manager.ensureProviders(organizationId)) {
        if (this.manager.isLive(row)) await this.sync(row, { fresh: true });
      }
    } else {
      await this.refreshStale(organizationId);
    }
    const providers = await this.voices.providers(organizationId);
    const keyOf = new Map(providers.map((p) => [p.id, keyFromDb(p.key)]));
    const providerIds = q.providerKey?.length ? providers.filter((p) => q.providerKey!.includes(keyFromDb(p.key))).map((p) => p.id) : undefined;
    const [rows, total] = await this.voices.findPage(organizationId, userId, q, providerIds);
    return {
      items: rows.map((v) => voiceView(v, keyOf.get(v.providerId) ?? 'elevenlabs', userId)),
      total,
      page: q.page,
      pageSize: q.pageSize,
      pageCount: Math.max(1, Math.ceil(total / q.pageSize)),
    };
  }

  async facets(organizationId: string) {
    const [rows, providers] = await this.voices.facetSources(organizationId);
    const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b));
    return {
      languages: uniq(rows.flatMap((r) => [r.language, ...r.languages])),
      accents: uniq(rows.map((r) => r.accent)),
      emotions: uniq(rows.flatMap((r) => r.emotions)),
      styles: uniq(rows.map((r) => r.speakingStyle)),
      tags: uniq(rows.flatMap((r) => r.tags)),
      providers: providers.map((p) => ({ key: keyFromDb(p.key), name: p.name })),
    };
  }

  /** A library voice by id, or by the provider's voice id. */
  async findRow(organizationId: string, idOrProviderVoiceId: string): Promise<VoiceRow & { provider: ProviderRow }> {
    const row = await this.voices.findWithProvider(organizationId, UUID.test(idOrProviderVoiceId) ? { id: idOrProviderVoiceId } : { providerVoiceId: idOrProviderVoiceId });
    if (!row) throw voiceError(404, 'VOICE_NOT_FOUND', 'Voice not found in the library.');
    const { clone, ...voice } = row;
    // A different code on purpose: callers fall back to the provider for VOICE_NOT_FOUND, which would
    // let anyone who knows the provider's voice id speak with a colleague's private clone.
    if (clone && !(await this.voices.isVisible(row.id))) throw voiceError(404, 'VOICE_NOT_AVAILABLE', 'This voice is not available to you.');
    if (clone && !clone.enabled) throw voiceError(409, 'VOICE_CLONE_DISABLED', 'The organization owner switched this voice off.');
    return voice;
  }

  /** One voice; `live` re-reads it from the provider and updates the stored metadata. */
  async get(organizationId: string, userId: string | null, idOrProviderVoiceId: string, live = false) {
    let row = await this.findRow(organizationId, idOrProviderVoiceId);
    if (live && this.manager.isLive(row.provider)) {
      const { value: rv } = await this.manager.execute(row.provider, 'voices.get', (p) => p.getVoice(row.providerVoiceId));
      await this.voices.update(row.id, { name: rv.name, description: rv.description, accent: rv.accent, labels: rv.labels as Prisma.InputJsonValue, previewUrl: rv.previewUrl, tags: rv.tags, synced: true });
      row = await this.findRow(organizationId, row.id);
    }
    const favorite = userId ? await this.voices.findFavorite(row.id, userId) : null;
    return voiceView({ ...row, favorites: favorite ? [{ userId: favorite.userId }] : [] }, keyFromDb(row.provider.key), userId);
  }

  async favorite(organizationId: string, userId: string, id: string, favorite: boolean) {
    const row = await this.findRow(organizationId, id);
    if (favorite) {
      await this.voices.addFavorite(row.id, userId);
    } else {
      await this.voices.removeFavorite(row.id, userId);
    }
    return this.get(organizationId, userId, row.id);
  }

  /** Adds (or refreshes) one provider voice in the library, e.g. a new clone. */
  /** Adds or refreshes a provider voice in the library. `createdById` is kept only when the voice is new (clones). */
  async upsertProviderVoice(row: ProviderRow, rv: ProviderVoice, opts: { createdById?: string | null } = {}): Promise<VoiceRow> {
    const data = {
      name: rv.name,
      description: rv.description,
      language: rv.language || 'en-US',
      languages: rv.languages.length ? rv.languages : [rv.language || 'en-US'],
      gender: upper<VoiceRow['gender']>(rv.gender),
      age: upper<VoiceRow['age']>(rv.age),
      accent: rv.accent,
      emotions: rv.emotions,
      speakingStyle: rv.speakingStyle,
      category: upper<VoiceRow['category']>(rv.category),
      quality: upper<VoiceRow['quality']>(rv.quality),
      tags: rv.tags,
      labels: rv.labels as Prisma.InputJsonValue,
      previewUrl: rv.previewUrl,
      synced: true,
    };
    return this.voices.upsertByProviderVoiceId(
      row.id,
      rv.providerVoiceId,
      { organizationId: row.organizationId, providerId: row.id, providerVoiceId: rv.providerVoiceId, previewText: `Hi, I'm ${rv.name}. This is how I sound.`, createdById: opts.createdById ?? null, ...data },
      data,
    );
  }

  async invalidate(providerId: string) {
    await this.cache.del(`voice:remote:${providerId}`);
  }
}
