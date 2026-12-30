import { AuditService } from '#app/services/audit/audit.service.js';
import { voiceError } from '#app/services/voice/exceptions/voice-http.exception.js';
import { VoiceSectorsRepository, type SwitchableKind } from '#app/repositories/voice/voice-sectors.repository.js';
import { assertEverySector, currentSector } from '#app/utils/sector-scope.js';

const ENTITY: Record<SwitchableKind, string> = {
  agents: 'VoiceAgent', profiles: 'VoiceProfile', clones: 'VoiceClone', knowledge: 'VoiceKnowledgeSource',
};

/**
 * The sector workspace: which departments a person builds agents for and what each one already has,
 * and the organization owner's switch to turn off any agent, voice or knowledge source.
 */
export class VoiceSectorsService {
  constructor(private readonly repo: VoiceSectorsRepository, private readonly audit: AuditService) {}

  async list(organizationId: string) {
    const scope = currentSector();
    const [departments, counts] = await Promise.all([
      this.repo.departments(organizationId, scope.all ? undefined : scope.departmentIds),
      this.repo.counts(organizationId),
    ]);
    const totals = (rows: { departmentId: string | null; _count: { _all: number } }[], includeShared = false) => {
      const byDepartment = new Map<string, number>();
      let shared = 0;
      for (const { departmentId, _count } of rows) {
        if (departmentId) byDepartment.set(departmentId, (byDepartment.get(departmentId) ?? 0) + _count._all);
        else if (includeShared) shared += _count._all;
      }
      return { byDepartment, shared };
    };
    const agents = totals(counts.agents);
    const published = totals(counts.agents.filter(a => a.status === 'PUBLISHED'));
    const profiles = totals(counts.profiles, true);
    const knowledge = totals(counts.knowledge, true);
    return {
      /** Owners work in every department; everyone else in the listed ones. */
      everySector: scope.all,
      /** Where the caller's new agents, voices and knowledge go unless they say otherwise. */
      defaultSectorId: scope.all ? null : (scope.departmentIds[0] ?? null),
      items: departments.map((d) => ({
        id: d.id, name: d.name, description: d.description ?? null, memberCount: d._count.members,
        agents: agents.byDepartment.get(d.id) ?? 0,
        publishedAgents: published.byDepartment.get(d.id) ?? 0,
        voiceProfiles: (profiles.byDepartment.get(d.id) ?? 0) + profiles.shared,
        knowledgeSources: (knowledge.byDepartment.get(d.id) ?? 0) + knowledge.shared,
      })),
    };
  }

  async setEnabled(organizationId: string, kind: SwitchableKind, id: string, enabled: boolean) {
    assertEverySector('switch agents, voices and knowledge on or off');
    const before = await this.repo.find(organizationId, kind, id);
    if (!before) throw voiceError(404, 'RESOURCE_NOT_FOUND', 'Resource not found.');
    if (before.enabled !== enabled) {
      await this.repo.setEnabled(organizationId, kind, id, enabled);
      await this.audit.record('UPDATE', {
        module: 'voice', entityType: ENTITY[kind], entityId: id, organizationId, before: { enabled: before.enabled }, after: { enabled },
      });
    }
    return { id, enabled };
  }
}
