import { visibleWhere } from '#app/utils/sector-scope.js';
import { PrismaService } from '#app/prisma/prisma.service.js';

/** The reads speech needs to resolve a synthesis target: agent voice, profile with voice and provider, org pronunciation. */
export class VoiceSpeechRepository {
  constructor(private readonly prisma: PrismaService) {}

  agentVoice(organizationId: string, agentId: string) {
    return this.prisma.voiceAgent.findFirst({ where: { id: agentId, organizationId, ...visibleWhere() }, select: { voiceProfileId: true, name: true } });
  }

  /** A profile named by the caller must be visible to them; an agent's own profile comes with the agent. */
  profileWithVoice(organizationId: string, profileId: string, viaAgent: boolean) {
    return this.prisma.voiceProfile.findFirst({
      where: { id: profileId, organizationId, ...(viaAgent ? {} : visibleWhere()) },
      include: { voice: { include: { provider: true, clone: { select: { enabled: true } } } } },
    });
  }

  organizationPronunciation(organizationId: string) {
    return this.prisma.voiceSettings.findUnique({ where: { organizationId }, select: { pronunciation: true } });
  }
}
