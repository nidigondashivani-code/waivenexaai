import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

/** The reads speech needs to resolve a synthesis target: agent voice, profile with voice and provider, org pronunciation. */
@Injectable()
export class VoiceSpeechRepository {
  constructor(private readonly prisma: PrismaService) {}

  agentVoice(organizationId: string, agentId: string) {
    return this.prisma.voiceAgent.findFirst({ where: { id: agentId, organizationId }, select: { voiceProfileId: true, name: true } });
  }

  profileWithVoice(organizationId: string, profileId: string) {
    return this.prisma.voiceProfile.findFirst({ where: { id: profileId, organizationId }, include: { voice: { include: { provider: true } } } });
  }

  organizationPronunciation(organizationId: string) {
    return this.prisma.voiceSettings.findUnique({ where: { organizationId }, select: { pronunciation: true } });
  }
}
