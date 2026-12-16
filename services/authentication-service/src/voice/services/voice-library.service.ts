import { Injectable, Logger } from '@nestjs/common';
import { CacheService } from '../../common/cache/cache.service.js';
import { ilike } from '../../common/http/pagination.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { LibraryQueryDto } from '../dto/library.dto.js';
import { voiceError } from '../exceptions/voice-http.exception.js';
import type { ProviderVoice } from '../interfaces/voice-provider.interface.js';
import { keyFromDb, upper, voiceView, type ProviderRow, type VoiceRow } from '../utils/views.js';
import { VoiceProviderManager } from './voice-provider-manager.service.js';

/** Most voices one sync reads from a provider (10 pages of 100). */
const MAX_SYNC_VOICES = 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SORTS = { name: 'name', usage: 'usageCount', usageCount: 'usageCount', createdAt: 'createdAt', language: 'language' } as const;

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
@Injectable()
export class VoiceLibraryService {
  private readonly logger = new Logger('VoiceLibrary');

  constructor(
    private readonly prisma: PrismaService,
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
    const existing = await this.prisma.voice.findMany({ where: { providerId: row.id } });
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
        await this.prisma.voice.update({ where: { id: current.id }, data: attrs });
        updated++;
      } else {
        await this.prisma.voice.create({
          data: { organizationId: row.organizationId, providerId: row.id, providerVoiceId: rv.providerVoiceId, previewText: `Hi, I'm ${rv.name}. This is how I sound.`, ...attrs },
        });
        added++;
      }
    }
    // Synced voices the provider no longer has go, unless a profile still uses them (they are kept, unsynced).
    const stale = existing.filter((v) => v.synced && !seen.has(v.providerVoiceId));
    let removed = 0;
    for (const v of stale) {
      const inUse = await this.prisma.voiceProfile.count({ where: { voiceId: v.id } });
      if (inUse) await this.prisma.voice.update({ where: { id: v.id }, data: { synced: false } });
      else {
        await this.prisma.voice.delete({ where: { id: v.id } });
        removed++;
      }
    }
    await this.prisma.voiceProvider.update({ where: { id: row.id }, data: { lastSyncedAt: new Date() } });
    const total = await this.prisma.voice.count({ where: { providerId: row.id, synced: true } });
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

  /* ------------------------------------------------------------------- reads */

  async list(organizationId: string, userId: string | null, q: LibraryQueryDto) {
    if (q.refresh) {
      for (const row of await this.manager.ensureProviders(organizationId)) {
        if (this.manager.isLive(row)) await this.sync(row, { fresh: true });
      }
    } else {
      await this.refreshStale(organizationId);
    }
    const providers = await this.prisma.voiceProvider.findMany({ where: { organizationId } });
    const keyOf = new Map(providers.map((p) => [p.id, keyFromDb(p.key)]));
    const where: Prisma.VoiceWhereInput = { organizationId };
    const and: Prisma.VoiceWhereInput[] = [];
    if (q.search) and.push({ OR: [{ name: ilike(q.search) }, { description: ilike(q.search) }, { accent: ilike(q.search) }, { providerVoiceId: q.search }] });
    if (q.providerKey?.length) where.providerId = { in: providers.filter((p) => q.providerKey!.includes(keyFromDb(p.key))).map((p) => p.id) };
    if (q.language?.length) and.push({ OR: q.language.map((l) => (l.includes('-') ? { language: l } : { language: { startsWith: l } })) });
    if (q.gender?.length) where.gender = { in: q.gender.map((g) => upper<VoiceRow['gender']>(g)) };
    if (q.age?.length) where.age = { in: q.age.map((a) => upper<VoiceRow['age']>(a)) };
    if (q.category?.length) where.category = { in: q.category.map((c) => upper<VoiceRow['category']>(c)) };
    if (q.quality?.length) where.quality = { in: q.quality.map((c) => upper<VoiceRow['quality']>(c)) };
    if (q.accent?.length) where.accent = { in: q.accent };
    if (q.tag?.length) where.tags = { hasSome: q.tag };
    if (q.synced !== undefined) where.synced = q.synced;
    if (q.favorite && userId) where.favorites = { some: { userId } };
    if (and.length) where.AND = and;

    const field = SORTS[(q.sort ?? 'name') as keyof typeof SORTS] ?? 'name';
    const order = q.sort ? q.order : 'asc';
    const [rows, total] = await Promise.all([
      this.prisma.voice.findMany({
        where,
        include: { favorites: { where: { userId: userId ?? '00000000-0000-0000-0000-000000000000' }, select: { userId: true } } },
        orderBy: [{ [field]: order }, { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.voice.count({ where }),
    ]);
    return {
      items: rows.map((v) => voiceView(v, keyOf.get(v.providerId) ?? 'elevenlabs', userId)),
      total,
      page: q.page,
      pageSize: q.pageSize,
      pageCount: Math.max(1, Math.ceil(total / q.pageSize)),
    };
  }

  async facets(organizationId: string) {
    const [rows, providers] = await Promise.all([
      this.prisma.voice.findMany({ where: { organizationId }, select: { language: true, languages: true, accent: true, emotions: true, speakingStyle: true, tags: true } }),
      this.prisma.voiceProvider.findMany({ where: { organizationId }, select: { key: true, name: true } }),
    ]);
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
    const row = await this.prisma.voice.findFirst({
      where: UUID.test(idOrProviderVoiceId) ? { organizationId, id: idOrProviderVoiceId } : { organizationId, providerVoiceId: idOrProviderVoiceId },
      include: { provider: true },
    });
    if (!row) throw voiceError(404, 'VOICE_NOT_FOUND', 'Voice not found in the library.');
    return row;
  }

  /** One voice; `live` re-reads it from the provider and updates the stored metadata. */
  async get(organizationId: string, userId: string | null, idOrProviderVoiceId: string, live = false) {
    let row = await this.findRow(organizationId, idOrProviderVoiceId);
    if (live && this.manager.isLive(row.provider)) {
      const { value: rv } = await this.manager.execute(row.provider, 'voices.get', (p) => p.getVoice(row.providerVoiceId));
      await this.prisma.voice.update({
        where: { id: row.id },
        data: { name: rv.name, description: rv.description, accent: rv.accent, labels: rv.labels as Prisma.InputJsonValue, previewUrl: rv.previewUrl, tags: rv.tags, synced: true },
      });
      row = await this.findRow(organizationId, row.id);
    }
    const favorite = userId ? await this.prisma.voiceFavorite.findUnique({ where: { voiceId_userId: { voiceId: row.id, userId } } }) : null;
    return voiceView({ ...row, favorites: favorite ? [{ userId: favorite.userId }] : [] }, keyFromDb(row.provider.key), userId);
  }

  async favorite(organizationId: string, userId: string, id: string, favorite: boolean) {
    const row = await this.findRow(organizationId, id);
    if (favorite) {
      await this.prisma.voiceFavorite.upsert({ where: { voiceId_userId: { voiceId: row.id, userId } }, create: { voiceId: row.id, userId }, update: {} });
    } else {
      await this.prisma.voiceFavorite.deleteMany({ where: { voiceId: row.id, userId } });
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
    return this.prisma.voice.upsert({
      where: { providerId_providerVoiceId: { providerId: row.id, providerVoiceId: rv.providerVoiceId } },
      create: { organizationId: row.organizationId, providerId: row.id, providerVoiceId: rv.providerVoiceId, previewText: `Hi, I'm ${rv.name}. This is how I sound.`, createdById: opts.createdById ?? null, ...data },
      update: data,
    });
  }

  async invalidate(providerId: string) {
    await this.cache.del(`voice:remote:${providerId}`);
  }
}
