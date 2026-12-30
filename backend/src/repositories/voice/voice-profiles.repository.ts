import { ilike, sortArgs } from '#app/dto/common/pagination.js';
import { USER_SUMMARY_SELECT } from '#app/models/user-summary.js';
import type { Prisma } from '#app/prisma/generated/prisma/client.js';
import { PrismaService } from '#app/prisma/prisma.service.js';
import type { ProfileListQueryDto } from '#app/dto/voice/profile.dto.js';
import type { VoiceProviderKey } from '#app/interfaces/voice/voice-provider.interface.js';
import { visibleWhere } from '#app/utils/sector-scope.js';
import { keyToDb, type ProfileRow, type VoiceRow } from '#app/helpers/voice/views.js';

export type ProfileWithVoice = ProfileRow & { department: { id: string; name: string } | null; voice: VoiceRow & { provider: { key: string } } };

const INCLUDE = { voice: { include: { provider: { select: { key: true } } } }, department: { select: { id: true, name: true } } } as const;

/** Data access for voice profiles, scoped by organization. */
export class VoiceProfilesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findPage(organizationId: string, q: ProfileListQueryDto): Promise<[ProfileWithVoice[], number]> {
    const and: Prisma.VoiceProfileWhereInput[] = [visibleWhere()];
    if (q.departmentId) {
      and.push({
        OR: [
          { departmentId: q.departmentId },
          { departmentId: null },
          { agents: { some: { departmentId: q.departmentId } } },
        ],
      });
    }
    const where: Prisma.VoiceProfileWhereInput = { organizationId, AND: and };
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

  /** `anySector` reads a profile reached through an agent the caller was already allowed to see. */
  async findWithVoice(organizationId: string, id: string, anySector = false): Promise<ProfileWithVoice | null> {
    return (await this.prisma.voiceProfile.findFirst({ where: { id, organizationId, ...(anySector ? {} : visibleWhere()) }, include: INCLUDE })) as ProfileWithVoice | null;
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
