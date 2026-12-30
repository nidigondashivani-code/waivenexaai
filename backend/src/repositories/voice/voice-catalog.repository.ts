import type { Prisma } from '#app/prisma/generated/prisma/client.js';
import type { VoiceKnowledgeType } from '#app/prisma/generated/prisma/enums.js';
import { ilike, pageArgs, sortArgs } from '#app/dto/common/pagination.js';
import { PrismaService } from '#app/prisma/prisma.service.js';
import type { DbClient, Transaction } from '#app/prisma/unit-of-work.js';
import { currentSector, manageableWhere, visibleWhere } from '#app/utils/sector-scope.js';
import { baseFilter } from '#app/repositories/knowledge/knowledge-access.filters.js';
import type { CatalogListQueryDto } from '#app/dto/voice/list.dto.js';

const DEPARTMENT = { select: { id: true, name: true } } as const;
/** Only the linked agents the caller can see are listed. */
const sourceInclude = () => ({
  agents: { where: { agent: { is: visibleWhere() } }, select: { agentId: true } },
  base: { select: { id: true, name: true, archivedAt: true, _count: { select: { documents: true } } } },
  department: DEPARTMENT,
}) satisfies Prisma.VoiceKnowledgeSourceInclude;
const workflowInclude = () => ({
  agents: { where: visibleWhere(), select: { id: true } },
  department: DEPARTMENT,
}) satisfies Prisma.VoiceWorkflowInclude;

export type KnowledgeSourceRow = Prisma.VoiceKnowledgeSourceGetPayload<{ include: ReturnType<typeof sourceInclude> }>;
export type WorkflowRow = Prisma.VoiceWorkflowGetPayload<{ include: ReturnType<typeof workflowInclude> }>;
export type WorkflowUpdate = Omit<Prisma.VoiceWorkflowUncheckedUpdateInput, 'id' | 'organizationId'>;
export type WorkflowCreate = Omit<Prisma.VoiceWorkflowUncheckedCreateInput, 'organizationId' | 'steps'> & { steps?: Prisma.InputJsonValue };

/**
 * Data access for the voice catalog: knowledge sources, workflows and the links between them and
 * voice agents. Every query is scoped by organizationId, and by the caller's sector.
 */
export class VoiceCatalogRepository {
  constructor(private readonly prisma: PrismaService) {}

  private listArgs(organizationId: string, q: CatalogListQueryDto) {
    const where = { organizationId, ...visibleWhere(), ...(q.departmentId && { departmentId: q.departmentId }), ...(q.search && { name: ilike(q.search) }) };
    const options = { where, ...pageArgs(q), orderBy: [sortArgs(q, ['name','createdAt','updatedAt'] as const, 'name'), { id: 'asc' as const }] };
    return { where, options };
  }

  sourcePage(organizationId: string, q: CatalogListQueryDto): Promise<[KnowledgeSourceRow[], number]> {
    const and: Prisma.VoiceKnowledgeSourceWhereInput[] = [visibleWhere()];
    if (q.departmentId) {
      and.push({
        OR: [
          { departmentId: q.departmentId },
          { departmentId: null },
          { agents: { some: { agent: { is: { departmentId: q.departmentId } } } } },
        ],
      });
    }
    const where: Prisma.VoiceKnowledgeSourceWhereInput = {
      organizationId,
      AND: and,
      ...(q.search && { name: ilike(q.search) }),
    };
    const options = { where, ...pageArgs(q), orderBy: [sortArgs(q, ['name','createdAt','updatedAt'] as const, 'name'), { id: 'asc' as const }] };
    return Promise.all([
      this.prisma.voiceKnowledgeSource.findMany({ ...options, include: sourceInclude() }),
      this.prisma.voiceKnowledgeSource.count({ where }),
    ]);
  }

  workflowPage(organizationId: string, q: CatalogListQueryDto): Promise<[WorkflowRow[], number]> {
    const { where, options } = this.listArgs(organizationId, q);
    return Promise.all([
      this.prisma.voiceWorkflow.findMany({ ...options, include: workflowInclude() }),
      this.prisma.voiceWorkflow.count({ where }),
    ]);
  }

  /** Number of the given agents the caller may attach things to. */
  countAgents(organizationId: string, ids: string[], db: DbClient = this.prisma) {
    return db.voiceAgent.count({ where: { organizationId, id: { in: ids }, ...manageableWhere() } });
  }

  /** Whether the knowledge base exists and the caller can read it (so their agents may answer from it). */
  async canReadBase(organizationId: string, baseId: string, db: DbClient = this.prisma) {
    const sector = currentSector();
    const where = baseFilter({ organizationId, all: sector.all, userId: sector.userId, departmentIds: sector.departmentIds, teams: [] });
    return !!await db.knowledgeBase.count({ where: { ...where, id: baseId } });
  }

  // Knowledge sources

  createSource(organizationId: string, data: { name: string; description?: string; config: Record<string, string>; type: VoiceKnowledgeType;
    baseId: string | null; departmentId: string | null; createdById: string | null }, tx: Transaction) {
    return tx.voiceKnowledgeSource.create({ data: { organizationId, ...data } });
  }

  findSource(organizationId: string, id: string, db: DbClient = this.prisma) {
    return db.voiceKnowledgeSource.findFirst({ where: { organizationId, id, ...visibleWhere() } });
  }

  updateSource(organizationId: string, id: string, data: Prisma.VoiceKnowledgeSourceUncheckedUpdateInput, db: DbClient = this.prisma) {
    return db.voiceKnowledgeSource.update({ where: { id, organizationId }, data });
  }

  /** Links exactly the given agents among those the caller manages; other departments' links stay as they are. */
  async linkSourceAgents(sourceId: string, agentIds: string[], tx: Transaction) {
    await tx.voiceAgentKnowledge.deleteMany({ where: { sourceId, agent: { is: manageableWhere() } } });
    if (agentIds.length) await tx.voiceAgentKnowledge.createMany({ data: agentIds.map(agentId => ({ sourceId, agentId })) });
  }

  getSource(organizationId: string, id: string, tx: Transaction) {
    return tx.voiceKnowledgeSource.findUniqueOrThrow({ where: { id, organizationId }, include: sourceInclude() });
  }

  /** Documents of the source's knowledge base, or the ones tagged for a source without one. */
  countDocuments(organizationId: string, source: { id: string; baseId: string | null }) {
    return this.prisma.knowledgeDocument.count({
      where: { organizationId, ...(source.baseId ? { baseId: source.baseId } : { tags: { has: 'voice-source:' + source.id } }) },
    });
  }

  markSourceSynced(organizationId: string, id: string, itemCount: number) {
    return this.prisma.voiceKnowledgeSource.update({ where: { id, organizationId }, data: { itemCount, lastSyncedAt: new Date(), status: 'SYNCED' },
      include: sourceInclude() });
  }

  deleteSource(organizationId: string, id: string) {
    return this.prisma.voiceKnowledgeSource.deleteMany({ where: { organizationId, id } });
  }

  // Workflows

  findWorkflow(organizationId: string, id: string) {
    return this.prisma.voiceWorkflow.findFirst({ where: { id, organizationId, ...visibleWhere() } });
  }

  updateWorkflow(organizationId: string, id: string, data: WorkflowUpdate, tx: Transaction) {
    return tx.voiceWorkflow.update({ where: { id, organizationId }, data });
  }

  createWorkflow(organizationId: string, data: WorkflowCreate, tx: Transaction) {
    return tx.voiceWorkflow.create({ data: { organizationId, steps: [], ...data } });
  }

  /** Points exactly the given agents at the workflow, detaching the others the caller manages. */
  async assignWorkflowAgents(organizationId: string, workflowId: string, agentIds: string[], tx: Transaction) {
    await tx.voiceAgent.updateMany({ where: { organizationId, workflowId, ...manageableWhere() }, data: { workflowId: null } });
    if (agentIds.length) await tx.voiceAgent.updateMany({ where: { organizationId, id: { in: agentIds } }, data: { workflowId } });
  }

  getWorkflow(organizationId: string, id: string, tx: Transaction) {
    return tx.voiceWorkflow.findUniqueOrThrow({ where: { id, organizationId }, include: workflowInclude() });
  }

  deleteWorkflow(organizationId: string, id: string) {
    return this.prisma.voiceWorkflow.deleteMany({ where: { organizationId, id } });
  }
}
