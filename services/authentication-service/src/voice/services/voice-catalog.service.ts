import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { ilike, pageArgs, paginated, sortArgs } from '../../common/http/pagination.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../../foundation/audit/audit.service.js';
import { VoiceKnowledgeType, VoiceWorkflowStatus } from '../../generated/prisma/enums.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { voiceError } from '../exceptions/voice-http.exception.js';
import type { VoiceListQueryDto } from '../dto/list.dto.js';

const nouns = {
  KNOWLEDGE_BASE: ['article', 'articles'], DOCUMENT: ['document', 'documents'], FAQ: ['FAQ', 'FAQs'],
  POLICY: ['policy', 'policies'], DATABASE: ['table', 'tables'], API: ['endpoint', 'endpoints'],
  WORKFLOW: ['rule', 'rules'], RAG: ['chunk', 'chunks'],
};
const agents = z.array(z.uuid()).max(500).transform(ids => [...new Set(ids)]);
const name = z.string().trim().min(1).max(150);
const description = z.string().max(4000);
const publicKey = z.string().min(1).max(100).refine(k => !/(password|secret|token|api[_-]?key|credential|private|__proto__|constructor)/i.test(k));
const sourceInput = z.strictObject({
  name, description: description.optional(), type: z.string().toUpperCase().pipe(z.enum(VoiceKnowledgeType)),
  config: z.record(publicKey, z.string().max(4096)), agentIds: agents.default([]),
});
const workflowInput = z.strictObject({
  name, description, status: z.enum(VoiceWorkflowStatus), agentIds: agents,
  steps: z.array(z.strictObject({
    id: name, label: name, enabled: z.boolean(),
    type: z.enum(['agent_input','knowledge_search','tool','api_call','crm','calendar','email','whatsapp','generate_response','voice_output']),
    config: z.record(publicKey, z.union([z.string().max(4096),z.number(),z.boolean()])),
  })).max(100),
}).partial();

function parse<T>(schema: z.ZodType<T>, raw: unknown) {
  const result = schema.safeParse(raw);
  if (!result.success) throw voiceError(400, 'VALIDATION_FAILED', 'Invalid field: ' + result.error.issues[0]?.path.join('.'));
  return result.data;
}

type Source = Prisma.VoiceKnowledgeSourceGetPayload<{ include: { agents: { select: { agentId: true } } } }>;
type Workflow = Prisma.VoiceWorkflowGetPayload<{ include: { agents: { select: { id: true } } } }>;
function sourceView({ agents, type, organizationId: _, ...row }: Source) {
  const unit = nouns[type][row.itemCount === 1 ? 0 : 1];
  return { ...row, type: type.toLowerCase(), itemLabel: row.itemCount.toLocaleString('en-US') + ' ' + unit,
    agentIds: agents.map(a => a.agentId) };
}
function workflowView({ agents, organizationId: _, ...row }: Workflow) {
  return { ...row, agentIds: agents.map(a => a.id), stats: { runsToday: 0, successRate: 0, avgLatencyMs: 0 } };
}

@Injectable()
export class VoiceCatalogService {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  private async checkAgents(tx: Prisma.TransactionClient, organizationId: string, ids: string[]) {
    if (ids.length && await tx.voiceAgent.count({ where: { organizationId, id: { in: ids } } }) !== ids.length) {
      throw voiceError(400, 'VALIDATION_FAILED', 'Unknown agent in this organization.');
    }
  }

  private record(organizationId: string, entityType: string, entityId: string, action: 'CREATE' | 'UPDATE' | 'DELETE') {
    return this.audit.record(action, { organizationId, entityType, entityId, module: 'voice' });
  }

  async list(organizationId: string, q: VoiceListQueryDto, kind: 'knowledge' | 'workflows') {
    const where = { organizationId, ...(q.search && { name: ilike(q.search) }) };
    const options = { where, ...pageArgs(q), orderBy: [sortArgs(q, ['name','createdAt','updatedAt'] as const, 'name'), { id: 'asc' as const }] };
    if (kind === 'knowledge') {
      const [rows, total] = await Promise.all([
        this.db.voiceKnowledgeSource.findMany({ ...options, include: { agents: { select: { agentId: true } } } }),
        this.db.voiceKnowledgeSource.count({ where }),
      ]);
      return paginated(rows.map(sourceView), total, q);
    }
    const [rows, total] = await Promise.all([
      this.db.voiceWorkflow.findMany({ ...options, include: { agents: { select: { id: true } } } }),
      this.db.voiceWorkflow.count({ where }),
    ]);
    return paginated(rows.map(workflowView), total, q);
  }

  async saveSource(organizationId: string, raw: unknown, id?: string) {
    const input = id ? undefined : parse(sourceInput, raw);
    const agentIds = input?.agentIds ?? parse(z.strictObject({ agentIds: agents }), raw).agentIds;
    const source = await this.db.$transaction(async tx => {
      await this.checkAgents(tx, organizationId, agentIds);
      if (input) {
        const { name, description, config, type } = input;
        id = (await tx.voiceKnowledgeSource.create({ data: { organizationId, name, description, config, type } })).id;
      } else if (!id || !await tx.voiceKnowledgeSource.count({ where: { organizationId, id } })) {
        throw voiceError(404, 'SOURCE_NOT_FOUND', 'Knowledge source not found.');
      }
      const sourceId = id;
      await tx.voiceAgentKnowledge.deleteMany({ where: { sourceId } });
      if (agentIds.length) await tx.voiceAgentKnowledge.createMany({ data: agentIds.map(agentId => ({ sourceId, agentId })) });
      return tx.voiceKnowledgeSource.findUniqueOrThrow({ where: { id: sourceId, organizationId }, include: { agents: { select: { agentId: true } } } });
    });
    await this.record(organizationId, 'VoiceKnowledgeSource', source.id, input ? 'CREATE' : 'UPDATE');
    return sourceView(source);
  }

  async duplicate(organizationId: string, id: string) {
    const row = await this.db.voiceWorkflow.findFirst({ where: { id, organizationId } });
    if (!row) throw voiceError(404, 'WORKFLOW_NOT_FOUND', 'Workflow not found.');
    return this.saveWorkflow(organizationId, { name: row.name.slice(0, 143) + ' (copy)', description: row.description, steps: row.steps });
  }

  async saveWorkflow(organizationId: string, raw: unknown, id?: string) {
    const { agentIds, ...data } = parse(workflowInput, raw);
    if (!id && !data.name) throw voiceError(400, 'VALIDATION_FAILED', 'Name is required.');
    const row = await this.db.$transaction(async tx => {
      if (agentIds) await this.checkAgents(tx, organizationId, agentIds);
      const current = id
        ? await tx.voiceWorkflow.update({ where: { id, organizationId }, data })
        : await tx.voiceWorkflow.create({ data: { organizationId, steps: [], ...data, name: data.name! } });
      if (agentIds) {
        await tx.voiceAgent.updateMany({ where: { organizationId, workflowId: current.id }, data: { workflowId: null } });
        if (agentIds.length) await tx.voiceAgent.updateMany({ where: { organizationId, id: { in: agentIds } }, data: { workflowId: current.id } });
      }
      return tx.voiceWorkflow.findUniqueOrThrow({ where: { id: current.id, organizationId }, include: { agents: { select: { id: true } } } });
    }).catch((error: unknown) => {
      if (error && typeof error === 'object' && 'code' in error) {
        if (error.code === 'P2002') throw voiceError(409, 'WORKFLOW_EXISTS', 'Workflow name already in use.');
        if (error.code === 'P2025') throw voiceError(404, 'WORKFLOW_NOT_FOUND', 'Workflow not found.');
      }
      throw error;
    });
    await this.record(organizationId, 'VoiceWorkflow', row.id, id ? 'UPDATE' : 'CREATE');
    return workflowView(row);
  }

  // Voice search uses the same tag in the Knowledge Platform. Never fetch arbitrary connector URLs here.
  async sync(organizationId: string, id: string) {
    const where = { id, organizationId };
    if (!await this.db.voiceKnowledgeSource.count({ where })) throw voiceError(404, 'SOURCE_NOT_FOUND', 'Knowledge source not found.');
    const itemCount = await this.db.knowledgeDocument.count({ where: { organizationId, tags: { has: 'voice-source:' + id } } });
    const row = await this.db.voiceKnowledgeSource.update({ where, data: { itemCount, lastSyncedAt: new Date(), status: 'SYNCED' },
      include: { agents: { select: { agentId: true } } } });
    await this.record(organizationId, 'VoiceKnowledgeSource', id, 'UPDATE');
    return sourceView(row);
  }

  async test(organizationId: string, id: string, raw: unknown) {
    const { input } = parse(z.strictObject({ input: z.string().trim().min(1).max(4000) }), raw);
    const row = await this.db.voiceWorkflow.findFirst({ where: { organizationId, id } });
    if (!row) throw voiceError(404, 'WORKFLOW_NOT_FOUND', 'Workflow not found.');
    const start = performance.now();
    const { steps = [] } = parse(workflowInput, { steps: row.steps });
    let output = input;
    const trace = steps.map(({ id: stepId, type, label, enabled, config }) => {
      const at = performance.now();
      const local = ['agent_input', 'generate_response', 'voice_output'].includes(type);
      if (enabled && type === 'generate_response' && typeof config.template === 'string') {
        output = config.template.replaceAll('{{input}}', () => input).slice(0, 4000);
      }
      const status = enabled && local ? 'ok' : 'skipped';
      const detail = !enabled ? 'Disabled' : local ? output : 'External action skipped during dry run';
      return { stepId, type, label, status, durationMs: Math.round(performance.now() - at), detail };
    });
    return { workflowId: id, input, output, totalMs: Math.round(performance.now() - start), steps: trace };
  }

  async remove(organizationId: string, id: string, kind: 'knowledge' | 'workflows') {
    const where = { organizationId, id };
    const result = kind === 'knowledge' ? await this.db.voiceKnowledgeSource.deleteMany({ where }) : await this.db.voiceWorkflow.deleteMany({ where });
    if (!result.count) throw voiceError(404, 'RESOURCE_NOT_FOUND', 'Resource not found.');
    await this.record(organizationId, kind === 'knowledge' ? 'VoiceKnowledgeSource' : 'VoiceWorkflow', id, 'DELETE');
    return { success: true };
  }
}
