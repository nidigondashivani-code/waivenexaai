import { PrismaService } from '#app/prisma/prisma.service.js';
import { manageableWhere, visibleWhere } from '#app/utils/sector-scope.js';

/** The voice resources that have an `enabled` switch. */
export type SwitchableKind = 'agents' | 'profiles' | 'clones' | 'knowledge';

/** Data access for the sector workspace: departments with what is in them, and the owner's on/off switch. */
export class VoiceSectorsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The given departments, or all of the organization's. */
  departments(organizationId: string, ids?: readonly string[]) {
    return this.prisma.department.findMany({
      where: { organizationId, ...(ids && { id: { in: [...ids] } }) },
      select: { id: true, name: true, description: true, _count: { select: { members: true } } },
      orderBy: { name: 'asc' },
    });
  }

  async counts(organizationId: string) {
    const mine = { organizationId, ...manageableWhere() };
    const [agents, profiles, knowledge] = await Promise.all([
      this.prisma.voiceAgent.groupBy({ by: ['departmentId', 'status'], where: { ...mine, status: { not: 'ARCHIVED' } }, _count: { _all: true } }),
      this.prisma.voiceProfile.groupBy({ by: ['departmentId'], where: mine, _count: { _all: true } }),
      this.prisma.voiceKnowledgeSource.groupBy({ by: ['departmentId'], where: mine, _count: { _all: true } }),
    ]);
    return { agents, profiles, knowledge };
  }

  find(organizationId: string, kind: SwitchableKind, id: string): Promise<{ name: string; enabled: boolean } | null> {
    const args = { where: { id, organizationId, ...(kind === 'clones' ? {} : visibleWhere()) }, select: { name: true, enabled: true } };
    if (kind === 'agents') return this.prisma.voiceAgent.findFirst(args);
    if (kind === 'profiles') return this.prisma.voiceProfile.findFirst(args);
    if (kind === 'clones') return this.prisma.voiceClone.findFirst(args);
    return this.prisma.voiceKnowledgeSource.findFirst(args);
  }

  async setEnabled(organizationId: string, kind: SwitchableKind, id: string, enabled: boolean): Promise<void> {
    const where = { id, organizationId };
    if (kind === 'agents') {
      await this.prisma.voiceAgent.update({ where, data: { enabled } });
      // A switched-off agent stops answering at once; switching it on again leaves it paused.
      if (!enabled) await this.prisma.voiceAgent.updateMany({ where: { ...where, status: 'PUBLISHED' }, data: { status: 'PAUSED' } });
    } else if (kind === 'profiles') await this.prisma.voiceProfile.update({ where, data: { enabled } });
    else if (kind === 'clones') await this.prisma.voiceClone.update({ where, data: { enabled } });
    else await this.prisma.voiceKnowledgeSource.update({ where, data: { enabled } });
  }
}
