import { ilike } from '#app/dto/common/pagination.js';
import { USER_SUMMARY_SELECT } from '#app/models/user-summary.js';
import type { Prisma } from '#app/prisma/generated/prisma/client.js';
import { PrismaService } from '#app/prisma/prisma.service.js';
import type { CloneListQueryDto } from '#app/dto/voice/clone.dto.js';
import { visibleClone } from './voice-access.filters.js';
import { upper, type CloneRow } from '#app/helpers/voice/views.js';

/**
 * Data access for cloned voices. Reads apply clone visibility (voice-access.filters.ts): private clones
 * are visible to their creator and the users they are shared with, team clones to their department.
 * Organization owners and API keys see all of them.
 */
export class VoiceClonesRepository {
  constructor(private readonly prisma: PrismaService) {}

  findPage(organizationId: string, q: CloneListQueryDto): Promise<[CloneRow[], number]> {
    const where: Prisma.VoiceCloneWhereInput = {
      AND: [
        { organizationId },
        visibleClone(),
        ...(q.departmentId ? [{ departmentId: q.departmentId }] : []),
        ...(q.status ? [{ status: upper<CloneRow['status']>(q.status) }] : []),
        ...(q.search ? [{ OR: [{ name: ilike(q.search) }, { description: ilike(q.search) }, { consentSpeakerName: ilike(q.search) }] }] : []),
      ],
    };
    return Promise.all([
      this.prisma.voiceClone.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.voiceClone.count({ where }),
    ]);
  }

  departments(ids: string[]) {
    return this.prisma.department.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  }

  findVisible(organizationId: string, id: string): Promise<CloneRow | null> {
    return this.prisma.voiceClone.findFirst({ where: { id, organizationId, ...visibleClone() } });
  }

  create(data: Prisma.VoiceCloneUncheckedCreateInput): Promise<CloneRow> {
    return this.prisma.voiceClone.create({ data });
  }

  update(id: string, data: Prisma.VoiceCloneUncheckedUpdateInput): Promise<CloneRow> {
    return this.prisma.voiceClone.update({ where: { id }, data });
  }

  delete(id: string) {
    return this.prisma.voiceClone.delete({ where: { id } });
  }

  /** Renames / re-describes the library voice of a clone. */
  updateVoice(voiceId: string, data: { name?: string; description?: string }) {
    return this.prisma.voice.update({ where: { id: voiceId }, data });
  }

  deleteVoice(voiceId: string) {
    return this.prisma.voice.delete({ where: { id: voiceId } });
  }

  countProfilesUsingVoice(voiceId: string): Promise<number> {
    return this.prisma.voiceProfile.count({ where: { voiceId } });
  }

  userSummaries(ids: string[]) {
    return this.prisma.user.findMany({ where: { id: { in: ids } }, select: USER_SUMMARY_SELECT });
  }

  providerKeys(providerIds: string[]) {
    return this.prisma.voiceProvider.findMany({ where: { id: { in: providerIds } }, select: { id: true, key: true } });
  }
}
