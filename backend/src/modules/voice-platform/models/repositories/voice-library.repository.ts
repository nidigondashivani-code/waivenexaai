import { Injectable } from '@nestjs/common';
import type { Prisma } from '#prisma/generated/prisma/client.js';
import { PrismaService } from '#prisma/prisma.service.js';
import { ilike } from '#common/controllers/http/pagination.js';
import type { LibraryQueryDto } from '../dto/library.dto.js';
import { upper, type ProviderRow, type VoiceRow } from '#modules/voice-platform/views/views.js';

/** Placeholder user id so the favorites include matches nothing for anonymous callers. */
const NO_USER = '00000000-0000-0000-0000-000000000000';
const SORTS = { name: 'name', usage: 'usageCount', usageCount: 'usageCount', createdAt: 'createdAt', language: 'language' } as const;

/** Data access for the voice library (voices table) and per-user favorites. */
@Injectable()
export class VoiceLibraryRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Every stored voice of a provider. */
  listByProvider(providerId: string): Promise<VoiceRow[]> {
    return this.prisma.voice.findMany({ where: { providerId } });
  }

  create(data: Prisma.VoiceUncheckedCreateInput): Promise<VoiceRow> {
    return this.prisma.voice.create({ data });
  }

  update(id: string, data: Prisma.VoiceUncheckedUpdateInput): Promise<VoiceRow> {
    return this.prisma.voice.update({ where: { id }, data });
  }

  delete(id: string) {
    return this.prisma.voice.delete({ where: { id } });
  }

  upsertByProviderVoiceId(providerId: string, providerVoiceId: string, create: Prisma.VoiceUncheckedCreateInput, update: Prisma.VoiceUncheckedUpdateInput): Promise<VoiceRow> {
    return this.prisma.voice.upsert({ where: { providerId_providerVoiceId: { providerId, providerVoiceId } }, create, update });
  }

  countProfilesUsingVoice(voiceId: string): Promise<number> {
    return this.prisma.voiceProfile.count({ where: { voiceId } });
  }

  countSynced(providerId: string): Promise<number> {
    return this.prisma.voice.count({ where: { providerId, synced: true } });
  }

  markProviderSynced(providerId: string, at: Date) {
    return this.prisma.voiceProvider.update({ where: { id: providerId }, data: { lastSyncedAt: at } });
  }

  providers(organizationId: string): Promise<ProviderRow[]> {
    return this.prisma.voiceProvider.findMany({ where: { organizationId } });
  }

  /**
   * A page of the organization's voices matching the library filters, with the caller's favorite
   * flag, plus the total. `providerIds` restricts the page to those providers (the providerKey filter).
   */
  findPage(organizationId: string, userId: string | null, q: LibraryQueryDto, providerIds?: string[]) {
    const where: Prisma.VoiceWhereInput = { organizationId };
    const and: Prisma.VoiceWhereInput[] = [];
    if (q.search) and.push({ OR: [{ name: ilike(q.search) }, { description: ilike(q.search) }, { accent: ilike(q.search) }, { providerVoiceId: q.search }] });
    if (providerIds) where.providerId = { in: providerIds };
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
    return Promise.all([
      this.prisma.voice.findMany({
        where,
        include: { favorites: { where: { userId: userId ?? NO_USER }, select: { userId: true } } },
        orderBy: [{ [field]: order }, { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.voice.count({ where }),
    ]);
  }

  /** The attributes the library filters are built from, plus the organization's providers. */
  facetSources(organizationId: string) {
    return Promise.all([
      this.prisma.voice.findMany({ where: { organizationId }, select: { language: true, languages: true, accent: true, emotions: true, speakingStyle: true, tags: true } }),
      this.prisma.voiceProvider.findMany({ where: { organizationId }, select: { key: true, name: true } }),
    ]);
  }

  /** A voice of the organization by library id or by the provider's voice id, with its provider. */
  findWithProvider(organizationId: string, ref: { id: string } | { providerVoiceId: string }): Promise<(VoiceRow & { provider: ProviderRow }) | null> {
    return this.prisma.voice.findFirst({ where: { organizationId, ...ref }, include: { provider: true } });
  }

  findFavorite(voiceId: string, userId: string) {
    return this.prisma.voiceFavorite.findUnique({ where: { voiceId_userId: { voiceId, userId } } });
  }

  addFavorite(voiceId: string, userId: string) {
    return this.prisma.voiceFavorite.upsert({ where: { voiceId_userId: { voiceId, userId } }, create: { voiceId, userId }, update: {} });
  }

  removeFavorite(voiceId: string, userId: string) {
    return this.prisma.voiceFavorite.deleteMany({ where: { voiceId, userId } });
  }
}
