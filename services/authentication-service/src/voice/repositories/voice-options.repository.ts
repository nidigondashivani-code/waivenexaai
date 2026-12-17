import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Transaction } from '../../prisma/unit-of-work.js';

/**
 * Data access for organization voice settings (voice_settings) and the provider / agent / voice
 * lookups that validate them. Every query is scoped by organizationId.
 */
@Injectable()
export class VoiceOptionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findSettings(organizationId: string) {
    return this.prisma.voiceSettings.findUnique({ where: { organizationId } });
  }

  findDefaultProviderId(organizationId: string) {
    return this.prisma.voiceProvider.findFirst({ where: { organizationId, isDefault: true }, select: { id: true } });
  }

  organizationTimezone(organizationId: string) {
    return this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { timezone: true } });
  }

  countAgents(organizationId: string, ids: string[], tx: Transaction) {
    return tx.voiceAgent.count({ where: { organizationId, id: { in: ids } } });
  }

  countEnabledProviders(organizationId: string, ids: string[], tx: Transaction) {
    return tx.voiceProvider.count({ where: { organizationId, id: { in: ids }, enabled: true } });
  }

  countVoice(organizationId: string, voiceId: string, providerId: string | null | undefined, tx: Transaction) {
    return tx.voice.count({ where: { organizationId, id: voiceId, ...(providerId && { providerId }) } });
  }

  /** Makes the given provider the organization's only default. */
  async setDefaultProvider(organizationId: string, providerId: string, tx: Transaction) {
    await tx.voiceProvider.updateMany({ where: { organizationId }, data: { isDefault: false } });
    await tx.voiceProvider.update({ where: { organizationId, id: providerId }, data: { isDefault: true } });
  }

  upsertSettings(organizationId: string, update: Prisma.VoiceSettingsUncheckedUpdateInput,
    create: Omit<Prisma.VoiceSettingsUncheckedCreateInput, 'organizationId'>, tx: Transaction) {
    return tx.voiceSettings.upsert({ where: { organizationId }, update, create: { ...create, organizationId } });
  }

  providerIds(organizationId: string) {
    return this.prisma.voiceProvider.findMany({ where: { organizationId }, select: { id: true } });
  }

  clearProviderSync(organizationId: string) {
    return this.prisma.voiceProvider.updateMany({ where: { organizationId }, data: { lastSyncedAt: null } });
  }
}
