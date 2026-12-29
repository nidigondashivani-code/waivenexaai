import { ilike, sortArgs } from '#app/dto/common/pagination.js';
import { USER_SUMMARY_SELECT } from '#app/models/user-summary.js';
import type { Prisma } from '#app/prisma/generated/prisma/client.js';
import { PrismaService } from '#app/prisma/prisma.service.js';
import type { DbClient, Transaction } from '#app/prisma/unit-of-work.js';
import type { AgentListQueryDto } from '#app/dto/voice/agent-voice.dto.js';
import { manageableWhere, visibleWhere } from '#app/utils/sector-scope.js';
import type { AgentRow } from '#app/helpers/voice/views.js';

/**
 * Data access for voice agents and what an agent view joins (department, voice profile, creator,
 * knowledge links, call statistics). Every query is scoped by organizationId, and what the caller
 * names (agents, profiles, workflows, knowledge sources) also by their sector.
 */
export class VoiceAgentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /* ------------------------------------------------------------------ reads */

  findById(organizationId: string, id: string): Promise<AgentRow | null> {
    return this.prisma.voiceAgent.findFirst({ where: { id, organizationId, ...visibleWhere() } });
  }

  findPage(organizationId: string, q: AgentListQueryDto): Promise<[AgentRow[], number]> {
    const where: Prisma.VoiceAgentWhereInput = { organizationId, AND: [visibleWhere()] };
    if (q.status?.length) where.status = { in: q.status };
    if (q.template) where.template = q.template;
    if (q.departmentId) where.departmentId = q.departmentId;
    if (q.voiceProfileId) where.voiceProfileId = q.voiceProfileId;
    if (q.search) where.OR = [{ name: ilike(q.search) }, { role: ilike(q.search) }, { description: ilike(q.search) }, { businessCategory: ilike(q.search) }];
    return Promise.all([
      this.prisma.voiceAgent.findMany({
        where,
        orderBy: [sortArgs(q, ['name', 'createdAt', 'updatedAt', 'status'] as const, 'updatedAt'), { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.voiceAgent.count({ where }),
    ]);
  }

  options(organizationId: string, q: AgentListQueryDto) {
    return this.prisma.voiceAgent.findMany({
      where: { organizationId, ...visibleWhere() },
      select: { id: true, name: true, role: true, template: true, status: true, avatar: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      skip: (q.page - 1) * q.pageSize, take: q.pageSize,
    });
  }

  summaryPage(organizationId: string, cursor?: string) {
    return this.prisma.voiceAgent.findMany({
      where: { organizationId, ...visibleWhere(), ...(cursor && { id: { gt: cursor } }) },
      select: { id: true, status: true }, orderBy: { id: 'asc' }, take: 500,
    });
  }

  organizationName(organizationId: string) {
    return this.prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true } });
  }

  /* ----------------------------------------------------- view relations */

  departments(organizationId: string, ids: string[]) {
    return this.prisma.department.findMany({ where: { id: { in: ids }, organizationId }, select: { id: true, name: true } });
  }

  profileNames(organizationId: string, ids: string[]) {
    return this.prisma.voiceProfile.findMany({
      where: { id: { in: ids }, organizationId },
      select: { id: true, name: true, enabled: true, voice: { select: { name: true, clone: { select: { enabled: true } } } } },
    });
  }

  userSummaries(ids: string[]) {
    return this.prisma.user.findMany({ where: { id: { in: ids } }, select: USER_SUMMARY_SELECT });
  }

  knowledgeLinks(agentIds: string[]) {
    return this.prisma.voiceAgentKnowledge.findMany({ where: { agentId: { in: agentIds } }, select: { agentId: true, sourceId: true } });
  }

  /** Switched-on knowledge sources of an agent that have a knowledge base to answer from. */
  answerSources(agentId: string) {
    return this.prisma.voiceKnowledgeSource.findMany({
      where: { enabled: true, baseId: { not: null }, agents: { some: { agentId } } },
      select: { id: true, type: true, baseId: true },
    });
  }

  /** Calls per agent, status and sentiment, with total duration. */
  callGroups(organizationId: string, agentIds: string[]) {
    return this.prisma.voiceCall.groupBy({ by: ['agentId', 'status', 'sentiment'], where: { organizationId, agentId: { in: agentIds } }, _count: { _all: true }, _sum: { durationSec: true } });
  }

  /** Calls per agent since `since`: when the call started; else when it was queued; else when it was created (as the web app counts). */
  callsSince(organizationId: string, agentIds: string[], since: Date) {
    return this.prisma.voiceCall.groupBy({
      by: ['agentId'],
      where: {
        organizationId,
        agentId: { in: agentIds },
        OR: [{ startedAt: { gte: since } }, { startedAt: null, queuedAt: { gte: since } }, { startedAt: null, queuedAt: null, createdAt: { gte: since } }],
      },
      _count: { _all: true },
    });
  }

  /* ------------------------------------------------------- voice profile */

  findProfile(organizationId: string, id: string) {
    return this.prisma.voiceProfile.findFirst({ where: { id, organizationId, ...manageableWhere() } });
  }

  profileNameTaken(organizationId: string, name: string) {
    return this.prisma.voiceProfile.findFirst({ where: { organizationId, name } });
  }

  /* -------------------------------------------------------------- writes */

  update(id: string, data: Prisma.VoiceAgentUncheckedUpdateInput): Promise<AgentRow> {
    return this.prisma.voiceAgent.update({ where: { id }, data });
  }

  updateInOrganization(organizationId: string, id: string, data: Prisma.VoiceAgentUncheckedUpdateInput, db: DbClient = this.prisma): Promise<AgentRow> {
    return db.voiceAgent.update({ where: { id, organizationId }, data });
  }

  /** Updates the agent only if it is unchanged since `updatedAt`; returns how many rows changed. */
  updateIfUnchanged(organizationId: string, id: string, updatedAt: Date, data: Prisma.VoiceAgentUncheckedUpdateManyInput) {
    return this.prisma.voiceAgent.updateMany({ where: { organizationId, id, updatedAt }, data });
  }

  deleteInOrganization(organizationId: string, id: string) {
    return this.prisma.voiceAgent.deleteMany({ where: { organizationId, id } });
  }

  /* -------------------------------------------- draft save (transaction) */

  findForUpdate(organizationId: string, id: string, tx: Transaction) {
    return tx.voiceAgent.findFirst({ where: { id, organizationId, ...visibleWhere() } });
  }

  async sourceIds(agentId: string, tx: Transaction): Promise<string[]> {
    return (await tx.voiceAgentKnowledge.findMany({ where: { agentId }, select: { sourceId: true } })).map((k) => k.sourceId);
  }

  countDepartment(organizationId: string, id: string, tx: Transaction) {
    return tx.department.count({ where: { id, organizationId } });
  }

  countProfile(organizationId: string, id: string, tx: Transaction) {
    return tx.voiceProfile.count({ where: { id, organizationId, enabled: true, ...visibleWhere() } });
  }

  countWorkflow(organizationId: string, id: string, tx: Transaction) {
    return tx.voiceWorkflow.count({ where: { id, organizationId, ...visibleWhere() } });
  }

  countKnowledgeSources(organizationId: string, ids: string[], tx: Transaction) {
    return tx.voiceKnowledgeSource.count({ where: { organizationId, id: { in: ids }, ...visibleWhere() } });
  }

  create(data: Prisma.VoiceAgentUncheckedCreateInput, tx: Transaction): Promise<AgentRow> {
    return tx.voiceAgent.create({ data });
  }

  /** Replaces the agent's knowledge source links. */
  async replaceKnowledge(agentId: string, sourceIds: string[], tx: Transaction) {
    await tx.voiceAgentKnowledge.deleteMany({ where: { agentId } });
    if (sourceIds.length) await tx.voiceAgentKnowledge.createMany({ data: sourceIds.map((sourceId) => ({ agentId, sourceId })) });
  }
}
