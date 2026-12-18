import { Injectable } from '@nestjs/common';
import { ilike, sortArgs } from '#common/controllers/http/pagination.js';
import { USER_SUMMARY_SELECT } from '#shared/models/entities/user-summary.js';
import type { Prisma } from '#prisma/generated/prisma/client.js';
import { PrismaService } from '#prisma/prisma.service.js';
import type { ProfileListQueryDto } from '../dto/profile.dto.js';
import type { VoiceProviderKey } from '../interfaces/voice-provider.interface.js';
import { keyToDb, type ProfileRow, type VoiceRow } from '#modules/voice-platform/views/views.js';

export type ProfileWithVoice = ProfileRow & { voice: VoiceRow & { provider: { key: string } } };

const INCLUDE = { voice: { include: { provider: { select: { key: true } } } } } as const;

/** Data access for voice profiles, scoped by organization. */
@Injectable()
export class VoiceProfilesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findPage(organizationId: string, q: ProfileListQueryDto): Promise<[ProfileWithVoice[], number]> {
    const where: Prisma.VoiceProfileWhereInput = { organizationId };
    if (q.search) where.OR = [{ name: ilike(q.search) }, { description: ilike(q.search) }];
    if (q.providerKey) where.voice = { provider: { key: keyToDb(q.providerKey as VoiceProviderKey) } };
    if (q.language) where.language = q.language.includes('-') ? q.language : { startsWith: q.language };
    const [rows, total] = await Promise.all([
      this.prisma.voiceProfile.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ isDefault: 'desc' }, sortArgs(q, ['name', 'createdAt', 'updatedAt'] as const, 'updatedAt')],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.voiceProfile.count({ where }),
    ]);
    return [rows as ProfileWithVoice[], total];
  }

  async findWithVoice(organizationId: string, id: string): Promise<ProfileWithVoice | null> {
    return (await this.prisma.voiceProfile.findFirst({ where: { id, organizationId }, include: INCLUDE })) as ProfileWithVoice | null;
  }

  /** A profile whose name matches case-insensitively, other than `exceptId`. */
  findNameClash(organizationId: string, name: string, exceptId?: string): Promise<ProfileRow | null> {
    return this.prisma.voiceProfile.findFirst({ where: { organizationId, name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) } });
  }

  /** A profile with exactly this name. */
  findByName(organizationId: string, name: string): Promise<ProfileRow | null> {
    return this.prisma.voiceProfile.findFirst({ where: { organizationId, name } });
  }

  oldest(organizationId: string): Promise<ProfileRow | null> {
    return this.prisma.voiceProfile.findFirst({ where: { organizationId }, orderBy: { createdAt: 'asc' } });
  }

  clearDefault(organizationId: string, exceptId?: string) {
    return this.prisma.voiceProfile.updateMany({ where: { organizationId, isDefault: true, ...(exceptId ? { id: { not: exceptId } } : {}) }, data: { isDefault: false } });
  }

  count(organizationId: string): Promise<number> {
    return this.prisma.voiceProfile.count({ where: { organizationId } });
  }

  create(data: Prisma.VoiceProfileUncheckedCreateInput): Promise<ProfileRow> {
    return this.prisma.voiceProfile.create({ data });
  }

  update(id: string, data: Prisma.VoiceProfileUncheckedUpdateInput): Promise<ProfileRow> {
    return this.prisma.voiceProfile.update({ where: { id }, data });
  }

  delete(id: string) {
    return this.prisma.voiceProfile.delete({ where: { id } });
  }

  countAgentsUsing(profileId: string): Promise<number> {
    return this.prisma.voiceAgent.count({ where: { voiceProfileId: profileId } });
  }

  userSummaries(ids: string[]) {
    return this.prisma.user.findMany({ where: { id: { in: ids } }, select: USER_SUMMARY_SELECT });
  }
}
