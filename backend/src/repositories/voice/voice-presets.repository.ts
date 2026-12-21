import type { Prisma, VoiceChangerPreset } from '#app/prisma/generated/prisma/client.js';
import { ilike, pageArgs } from '#app/dto/common/pagination.js';
import { USER_SUMMARY_SELECT } from '#app/models/user-summary.js';
import { PrismaService } from '#app/prisma/prisma.service.js';
import type { Transaction } from '#app/prisma/unit-of-work.js';
import { visibleVoice } from './voice-access.filters.js';
import type { VoiceListQueryDto } from '#app/dto/voice/list.dto.js';

export type PresetRow = VoiceChangerPreset;

/** Data access for voice changer presets. Every query is scoped by organizationId. */
export class VoicePresetsRepository {
  constructor(private readonly prisma: PrismaService) {}

  users(ids: string[]) {
    return this.prisma.user.findMany({ where: { id: { in: ids } }, select: USER_SUMMARY_SELECT });
  }

  page(organizationId: string, q: VoiceListQueryDto) {
    const where = { organizationId, ...(q.search && { name: ilike(q.search) }) };
    return Promise.all([
      this.prisma.voiceChangerPreset.findMany({ where, ...pageArgs(q), orderBy: [{ isDefault: 'desc' }, { name: 'asc' }] }),
      this.prisma.voiceChangerPreset.count({ where }),
    ]);
  }

  find(organizationId: string, id: string, tx?: Transaction) {
    return (tx ?? this.prisma).voiceChangerPreset.findFirst({ where: { organizationId, id } });
  }

  /** Serializes preset writes for one organization (row lock on the organization) until the transaction ends. */
  async lockOrganization(organizationId: string, tx: Transaction) {
    await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${organizationId}::uuid FOR UPDATE`;
  }

  countVoice(organizationId: string, voiceId: string, tx: Transaction) {
    return tx.voice.count({ where: { id: voiceId, organizationId, ...visibleVoice() } });
  }

  countDefaults(organizationId: string, tx: Transaction) {
    return tx.voiceChangerPreset.count({ where: { organizationId, isDefault: true } });
  }

  clearDefault(organizationId: string, tx: Transaction) {
    return tx.voiceChangerPreset.updateMany({ where: { organizationId, isDefault: true }, data: { isDefault: false } });
  }

  update(organizationId: string, id: string, data: Prisma.VoiceChangerPresetUncheckedUpdateInput, tx: Transaction) {
    return tx.voiceChangerPreset.update({ where: { organizationId, id }, data });
  }

  create(data: Prisma.VoiceChangerPresetUncheckedCreateInput, tx: Transaction) {
    return tx.voiceChangerPreset.create({ data });
  }

  delete(organizationId: string, id: string, tx: Transaction) {
    return tx.voiceChangerPreset.delete({ where: { organizationId, id } });
  }

  firstByName(organizationId: string, tx: Transaction) {
    return tx.voiceChangerPreset.findFirst({ where: { organizationId }, orderBy: { name: 'asc' } });
  }
}
