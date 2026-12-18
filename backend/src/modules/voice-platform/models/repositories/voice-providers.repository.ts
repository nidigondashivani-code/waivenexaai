import { Injectable } from '@nestjs/common';
import type { Prisma } from '#prisma/generated/prisma/client.js';
import { PrismaService } from '#prisma/prisma.service.js';
import type { ProviderRow } from '#modules/voice-platform/views/views.js';

/**
 * Data access for an organization's voice providers (VoiceProvider rows). Every lookup that takes
 * user input is scoped by organizationId.
 */
@Injectable()
export class VoiceProvidersRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The organization's providers, oldest first. */
  listByOrganization(organizationId: string): Promise<ProviderRow[]> {
    return this.prisma.voiceProvider.findMany({ where: { organizationId }, orderBy: { createdAt: 'asc' } });
  }

  create(data: Prisma.VoiceProviderUncheckedCreateInput): Promise<ProviderRow> {
    return this.prisma.voiceProvider.create({ data });
  }

  findById(organizationId: string, id: string): Promise<ProviderRow | null> {
    return this.prisma.voiceProvider.findFirst({ where: { id, organizationId } });
  }

  findByKey(organizationId: string, key: ProviderRow['key']): Promise<ProviderRow | null> {
    return this.prisma.voiceProvider.findFirst({ where: { organizationId, key } });
  }

  /** The oldest enabled provider, the successor when the default goes away. */
  firstEnabled(organizationId: string): Promise<ProviderRow | null> {
    return this.prisma.voiceProvider.findFirst({ where: { organizationId, enabled: true }, orderBy: { createdAt: 'asc' } });
  }

  count(organizationId: string): Promise<number> {
    return this.prisma.voiceProvider.count({ where: { organizationId } });
  }

  countOtherEnabled(organizationId: string, exceptId: string): Promise<number> {
    return this.prisma.voiceProvider.count({ where: { organizationId, enabled: true, id: { not: exceptId } } });
  }

  update(id: string, data: Prisma.VoiceProviderUncheckedUpdateInput): Promise<ProviderRow> {
    return this.prisma.voiceProvider.update({ where: { id }, data });
  }

  /** Clears the default flag on every other provider of the organization. */
  clearOtherDefaults(organizationId: string, exceptId: string) {
    return this.prisma.voiceProvider.updateMany({ where: { organizationId, isDefault: true, id: { not: exceptId } }, data: { isDefault: false } });
  }

  delete(id: string) {
    return this.prisma.voiceProvider.delete({ where: { id } });
  }

  /** Library voices per provider. */
  voiceCounts(providerIds: string[]) {
    return this.prisma.voice.groupBy({ by: ['providerId'], where: { providerId: { in: providerIds } }, _count: { _all: true } });
  }

  /** Voice profiles of the organization that use one of the provider's voices. */
  countProfilesUsingProvider(organizationId: string, providerId: string): Promise<number> {
    return this.prisma.voiceProfile.count({ where: { organizationId, voice: { providerId } } });
  }
}
