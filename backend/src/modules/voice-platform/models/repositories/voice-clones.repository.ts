import { Injectable } from '@nestjs/common';
import { ilike } from '#common/controllers/http/pagination.js';
import { USER_SUMMARY_SELECT } from '#shared/models/entities/user-summary.js';
import type { Prisma } from '#prisma/generated/prisma/client.js';
import { PrismaService } from '#prisma/prisma.service.js';
import type { CloneListQueryDto } from '../dto/clone.dto.js';
import { upper, type CloneRow } from '#modules/voice-platform/views/views.js';

/**
 * Data access for cloned voices. Reads apply clone visibility: private clones are visible to their
 * creator and the users they are shared with; a null userId (API key) sees the whole organization.
 */
@Injectable()
export class VoiceClonesRepository {
  constructor(private readonly prisma: PrismaService) {}

  private visibleWhere(organizationId: string, userId: string | null): Prisma.VoiceCloneWhereInput {
    return userId
      ? { organizationId, OR: [{ visibility: { not: 'PRIVATE' } }, { createdById: userId }, { sharedUserIds: { has: userId } }] }
      : { organizationId };
  }

  findPage(organizationId: string, userId: string | null, q: CloneListQueryDto): Promise<[CloneRow[], number]> {
    const where: Prisma.VoiceCloneWhereInput = {
      AND: [
        this.visibleWhere(organizationId, userId),
        ...(q.status ? [{ status: upper<CloneRow['status']>(q.status) }] : []),
        ...(q.search ? [{ OR: [{ name: ilike(q.search) }, { description: ilike(q.search) }, { consentSpeakerName: ilike(q.search) }] }] : []),
      ],
    };
    return Promise.all([
      this.prisma.voiceClone.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.voiceClone.count({ where }),
    ]);
  }

  findVisible(organizationId: string, userId: string | null, id: string): Promise<CloneRow | null> {
    return this.prisma.voiceClone.findFirst({ where: { AND: [{ id }, this.visibleWhere(organizationId, userId)] } });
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
