import { Injectable } from '@nestjs/common';
import type { Prisma } from '#prisma/generated/prisma/client.js';
import type { VoiceKnowledgeType } from '#prisma/generated/prisma/enums.js';
import { ilike, pageArgs, sortArgs } from '#common/controllers/http/pagination.js';
import { PrismaService } from '#prisma/prisma.service.js';
import type { DbClient, Transaction } from '#prisma/unit-of-work.js';
import type { VoiceListQueryDto } from '../dto/list.dto.js';

const SOURCE_INCLUDE = { agents: { select: { agentId: true } } } satisfies Prisma.VoiceKnowledgeSourceInclude;
const WORKFLOW_INCLUDE = { agents: { select: { id: true } } } satisfies Prisma.VoiceWorkflowInclude;

export type KnowledgeSourceRow = Prisma.VoiceKnowledgeSourceGetPayload<{ include: typeof SOURCE_INCLUDE }>;
export type WorkflowRow = Prisma.VoiceWorkflowGetPayload<{ include: typeof WORKFLOW_INCLUDE }>;
export type WorkflowUpdate = Omit<Prisma.VoiceWorkflowUncheckedUpdateInput, 'id' | 'organizationId'>;
export type WorkflowCreate = Omit<Prisma.VoiceWorkflowUncheckedCreateInput, 'organizationId' | 'steps'> & { steps?: Prisma.InputJsonValue };

/**
 * Data access for the voice catalog: knowledge sources, workflows and the links between them and
 * voice agents. Every query is scoped by organizationId.
 */
@Injectable()
export class VoiceCatalogRepository {
  constructor(private readonly prisma: PrismaService) {}

  private listArgs(organizationId: string, q: VoiceListQueryDto) {
    const where = { organizationId, ...(q.search && { name: ilike(q.search) }) };
    const options = { where, ...pageArgs(q), orderBy: [sortArgs(q, ['name','createdAt','updatedAt'] as const, 'name'), { id: 'asc' as const }] };
    return { where, options };
  }

  sourcePage(organizationId: string, q: VoiceListQueryDto): Promise<[KnowledgeSourceRow[], number]> {
    const { where, options } = this.listArgs(organizationId, q);
    return Promise.all([
      this.prisma.voiceKnowledgeSource.findMany({ ...options, include: SOURCE_INCLUDE }),
      this.prisma.voiceKnowledgeSource.count({ where }),
    ]);
  }

  workflowPage(organizationId: string, q: VoiceListQueryDto): Promise<[WorkflowRow[], number]> {
    const { where, options } = this.listArgs(organizationId, q);
    return Promise.all([
      this.prisma.voiceWorkflow.findMany({ ...options, include: WORKFLOW_INCLUDE }),
      this.prisma.voiceWorkflow.count({ where }),
    ]);
  }

  /** Number of the given agents that belong to the organization. */
  countAgents(organizationId: string, ids: string[], db: DbClient = this.prisma) {
    return db.voiceAgent.count({ where: { organizationId, id: { in: ids } } });
  }

  // Knowledge sources

  createSource(organizationId: string, data: { name: string; description?: string; config: Record<string, string>; type: VoiceKnowledgeType }, tx: Transaction) {
    return tx.voiceKnowledgeSource.create({ data: { organizationId, ...data } });
  }

  countSource(organizationId: string, id: string, db: DbClient = this.prisma) {
    return db.voiceKnowledgeSource.count({ where: { organizationId, id } });
  }

  async linkSourceAgents(sourceId: string, agentIds: string[], tx: Transaction) {
    await tx.voiceAgentKnowledge.deleteMany({ where: { sourceId } });
    if (agentIds.length) await tx.voiceAgentKnowledge.createMany({ data: agentIds.map(agentId => ({ sourceId, agentId })) });
  }

  getSource(organizationId: string, id: string, tx: Transaction) {
    return tx.voiceKnowledgeSource.findUniqueOrThrow({ where: { id, organizationId }, include: SOURCE_INCLUDE });
  }

  /** Documents in the Knowledge Platform tagged for this voice source. */
  countTaggedDocuments(organizationId: string, sourceId: string) {
    return this.prisma.knowledgeDocument.count({ where: { organizationId, tags: { has: 'voice-source:' + sourceId } } });
  }

  markSourceSynced(organizationId: string, id: string, itemCount: number) {
    return this.prisma.voiceKnowledgeSource.update({ where: { id, organizationId }, data: { itemCount, lastSyncedAt: new Date(), status: 'SYNCED' },
      include: SOURCE_INCLUDE });
  }

  deleteSource(organizationId: string, id: string) {
    return this.prisma.voiceKnowledgeSource.deleteMany({ where: { organizationId, id } });
  }

  // Workflows

  findWorkflow(organizationId: string, id: string) {
    return this.prisma.voiceWorkflow.findFirst({ where: { id, organizationId } });
  }

  updateWorkflow(organizationId: string, id: string, data: WorkflowUpdate, tx: Transaction) {
    return tx.voiceWorkflow.update({ where: { id, organizationId }, data });
  }

  createWorkflow(organizationId: string, data: WorkflowCreate, tx: Transaction) {
    return tx.voiceWorkflow.create({ data: { organizationId, steps: [], ...data } });
  }

  /** Points exactly the given agents at the workflow, detaching the others. */
  async assignWorkflowAgents(organizationId: string, workflowId: string, agentIds: string[], tx: Transaction) {
    await tx.voiceAgent.updateMany({ where: { organizationId, workflowId }, data: { workflowId: null } });
    if (agentIds.length) await tx.voiceAgent.updateMany({ where: { organizationId, id: { in: agentIds } }, data: { workflowId } });
  }

  getWorkflow(organizationId: string, id: string, tx: Transaction) {
    return tx.voiceWorkflow.findUniqueOrThrow({ where: { id, organizationId }, include: WORKFLOW_INCLUDE });
  }

  deleteWorkflow(organizationId: string, id: string) {
    return this.prisma.voiceWorkflow.deleteMany({ where: { organizationId, id } });
  }
}
