import { z } from 'zod';
import { paginated } from '#app/dto/common/pagination.js';
import { UnitOfWork, type Transaction } from '#app/prisma/unit-of-work.js';
import { AuditService } from '#app/services/audit/audit.service.js';
import { VoiceKnowledgeType, VoiceWorkflowStatus } from '#app/prisma/generated/prisma/enums.js';
import { voiceError } from '#app/services/voice/exceptions/voice-http.exception.js';
import { RequestContext } from '#app/utils/request-context.js';
import { assertCanManage, canManage, sectorFor } from '#app/utils/sector-scope.js';
import type { CatalogListQueryDto } from '#app/dto/voice/list.dto.js';
import { VoiceCatalogRepository, type KnowledgeSourceRow as Source, type WorkflowRow as Workflow } from '#app/repositories/voice/voice-catalog.repository.js';

const nouns = {
  KNOWLEDGE_BASE: ['article', 'articles'], DOCUMENT: ['document', 'documents'], FAQ: ['FAQ', 'FAQs'],
  POLICY: ['policy', 'policies'], DATABASE: ['table', 'tables'], API: ['endpoint', 'endpoints'],
  WORKFLOW: ['rule', 'rules'], RAG: ['chunk', 'chunks'],
};
const agents = z.array(z.uuid()).max(500).transform(ids => [...new Set(ids)]);
const name = z.string().trim().min(1).max(150);
const description = z.string().max(4000);
const publicKey = z.string().min(1).max(100).refine(k => !/(password|secret|token|api[_-]?key|credential|private|__proto__|constructor)/i.test(k));
const departmentId = z.uuid().nullish();
const sourceInput = z.strictObject({
  name, description: description.optional(), departmentId, baseId: z.uuid().nullish(), type: z.string().toUpperCase().pipe(z.enum(VoiceKnowledgeType)),
  config: z.record(publicKey, z.string().max(4096)).default({}), agentIds: agents.default([]),
});
const sourceUpdate = z.strictObject({ name, description, departmentId, baseId: z.uuid().nullable() }).partial();
const workflowInput = z.strictObject({
  name, description, departmentId, status: z.enum(VoiceWorkflowStatus), agentIds: agents,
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

function sourceView({ agents, type, organizationId: _, createdById, base, department, ...row }: Source) {
  // A source backed by a knowledge base is always current: agents search the base itself.
  const itemCount = base ? base._count.documents : row.itemCount;
  const unit = base ? (itemCount === 1 ? 'document' : 'documents') : nouns[type][itemCount === 1 ? 0 : 1];
  return { ...row, itemCount, type: type.toLowerCase(), itemLabel: itemCount.toLocaleString('en-US') + ' ' + unit,
    base: base && { id: base.id, name: base.name, archived: !!base.archivedAt }, department,
    canEdit: canManage({ departmentId: row.departmentId, createdById }),
    agentIds: agents.map(a => a.agentId) };
}
function workflowView({ agents, organizationId: _, createdById, ...row }: Workflow) {
  return { ...row, canEdit: canManage({ departmentId: row.departmentId, createdById }), agentIds: agents.map(a => a.id), stats: { runsToday: 0, successRate: 0, avgLatencyMs: 0 } };
}

const sourceSnapshot = (s: { name: string; description: string; type: string; baseId: string | null; departmentId: string | null }) =>
  ({ name: s.name, description: s.description, type: s.type, baseId: s.baseId, departmentId: s.departmentId });

/**
 * Knowledge sources and workflows, and the agents they are attached to. A source usually points at a
 * knowledge base: attaching it to an agent lets the agent answer from the base's documents and FAQs.
 */
export class VoiceCatalogService {
  constructor(private readonly repo: VoiceCatalogRepository, private readonly uow: UnitOfWork, private readonly audit: AuditService) {}

  private async checkAgents(tx: Transaction, organizationId: string, ids: string[]) {
    if (ids.length && await this.repo.countAgents(organizationId, ids, tx) !== ids.length) {
      throw voiceError(400, 'VALIDATION_FAILED', 'Unknown agent in this organization.');
    }
  }

  private async checkBase(organizationId: string, baseId: string | null | undefined, tx?: Transaction) {
    if (baseId && !await this.repo.canReadBase(organizationId, baseId, tx)) {
      throw voiceError(400, 'KNOWLEDGE_BASE_NOT_FOUND', 'Choose a knowledge base you have access to.');
    }
  }

  private async source(organizationId: string, id: string, tx?: Transaction) {
    const row = await this.repo.findSource(organizationId, id, tx);
    if (!row) throw voiceError(404, 'SOURCE_NOT_FOUND', 'Knowledge source not found.');
    return row;
  }

  private async workflow(organizationId: string, id: string) {
    const row = await this.repo.findWorkflow(organizationId, id);
    if (!row) throw voiceError(404, 'WORKFLOW_NOT_FOUND', 'Workflow not found.');
    return row;
  }

  private record(organizationId: string, entityType: string, entityId: string, action: 'CREATE' | 'UPDATE' | 'DELETE', values: { before?: object; after?: object }) {
    return this.audit.record(action, { organizationId, entityType, entityId, module: 'voice', ...values });
  }

  async list(organizationId: string, q: CatalogListQueryDto, kind: 'knowledge' | 'workflows') {
    if (kind === 'knowledge') {
      const [rows, total] = await this.repo.sourcePage(organizationId, q);
      return paginated(rows.map(sourceView), total, q);
    }
    const [rows, total] = await this.repo.workflowPage(organizationId, q);
    return paginated(rows.map(workflowView), total, q);
  }

  async saveSource(organizationId: string, raw: unknown, id?: string) {
    const input = id ? undefined : parse(sourceInput, raw);
    const agentIds = input?.agentIds ?? parse(z.strictObject({ agentIds: agents }), raw).agentIds;
    const source = await this.uow.run(async tx => {
      await this.checkAgents(tx, organizationId, agentIds);
      if (input) {
        const { name, description, config, type, baseId = null } = input;
        await this.checkBase(organizationId, baseId, tx);
        id = (await this.repo.createSource(organizationId, { name, description, config, type, baseId,
          departmentId: sectorFor(input.departmentId), createdById: RequestContext.get()?.userId ?? null }, tx)).id;
      } else await this.source(organizationId, id!, tx);
      const sourceId = id!;
      await this.repo.linkSourceAgents(sourceId, agentIds, tx);
      return this.repo.getSource(organizationId, sourceId, tx);
    });
    await this.record(organizationId, 'VoiceKnowledgeSource', source.id, input ? 'CREATE' : 'UPDATE',
      { after: { ...(input && sourceSnapshot(source)), agentIds: source.agents.map(a => a.agentId) } });
    return sourceView(source);
  }

  async updateSource(organizationId: string, id: string, raw: unknown) {
    const { departmentId, ...data } = parse(sourceUpdate, raw);
    const before = await this.source(organizationId, id);
    assertCanManage(before, 'knowledge source');
    if (data.baseId !== before.baseId) await this.checkBase(organizationId, data.baseId);
    const moved = departmentId !== undefined && departmentId !== before.departmentId;
    const after = await this.uow.run(async tx => {
      await this.repo.updateSource(organizationId, id, { ...data, ...(moved && { departmentId: sectorFor(departmentId) }) }, tx);
      return this.repo.getSource(organizationId, id, tx);
    });
    await this.record(organizationId, 'VoiceKnowledgeSource', id, 'UPDATE', { before: sourceSnapshot(before), after: sourceSnapshot(after) });
    return sourceView(after);
  }

  async duplicate(organizationId: string, id: string) {
    const row = await this.workflow(organizationId, id);
    return this.saveWorkflow(organizationId, { departmentId: canManage(row) ? row.departmentId : null, name: row.name.slice(0, 143) + ' (copy)', description: row.description, steps: row.steps });
  }

  async saveWorkflow(organizationId: string, raw: unknown, id?: string) {
    const { agentIds, departmentId, ...data } = parse(workflowInput, raw);
    if (!id && !data.name) throw voiceError(400, 'VALIDATION_FAILED', 'Name is required.');
    const before = id ? await this.workflow(organizationId, id) : null;
    if (before) assertCanManage(before, 'workflow');
    const moved = departmentId !== undefined && departmentId !== before?.departmentId;
    const row = await this.uow.run(async tx => {
      if (agentIds) await this.checkAgents(tx, organizationId, agentIds);
      const current = id
        ? await this.repo.updateWorkflow(organizationId, id, { ...data, ...(moved && { departmentId: sectorFor(departmentId) }) }, tx)
        : await this.repo.createWorkflow(organizationId, { ...data, name: data.name!, departmentId: sectorFor(departmentId),
            createdById: RequestContext.get()?.userId ?? null }, tx);
      if (agentIds) await this.repo.assignWorkflowAgents(organizationId, current.id, agentIds, tx);
      return this.repo.getWorkflow(organizationId, current.id, tx);
    }).catch((error: unknown) => {
      if (error && typeof error === 'object' && 'code' in error) {
        if (error.code === 'P2002') throw voiceError(409, 'WORKFLOW_EXISTS', 'Workflow name already in use.');
        if (error.code === 'P2025') throw voiceError(404, 'WORKFLOW_NOT_FOUND', 'Workflow not found.');
      }
      throw error;
    });
    const snapshot = (w: Pick<Workflow, 'name' | 'description' | 'status' | 'steps' | 'departmentId'>) =>
      ({ name: w.name, description: w.description, status: w.status, steps: w.steps, departmentId: w.departmentId });
    await this.record(organizationId, 'VoiceWorkflow', row.id, id ? 'UPDATE' : 'CREATE',
      { ...(before && { before: snapshot(before) }), after: { ...snapshot(row), ...(agentIds && { agentIds }) } });
    return workflowView(row);
  }

  // Counts what the Knowledge Platform holds for the source. Never fetch arbitrary connector URLs here.
  async sync(organizationId: string, id: string) {
    const source = await this.source(organizationId, id);
    assertCanManage(source, 'knowledge source');
    const itemCount = await this.repo.countDocuments(organizationId, source);
    const row = await this.repo.markSourceSynced(organizationId, id, itemCount);
    await this.record(organizationId, 'VoiceKnowledgeSource', id, 'UPDATE', { after: { synced: true, itemCount } });
    return sourceView(row);
  }

  async test(organizationId: string, id: string, raw: unknown) {
    const { input } = parse(z.strictObject({ input: z.string().trim().min(1).max(4000) }), raw);
    const row = await this.workflow(organizationId, id);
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
    const row = kind === 'knowledge' ? await this.source(organizationId, id) : await this.workflow(organizationId, id);
    assertCanManage(row, kind === 'knowledge' ? 'knowledge source' : 'workflow');
    const result = kind === 'knowledge' ? await this.repo.deleteSource(organizationId, id) : await this.repo.deleteWorkflow(organizationId, id);
    if (!result.count) throw voiceError(404, 'RESOURCE_NOT_FOUND', 'Resource not found.');
    await this.record(organizationId, kind === 'knowledge' ? 'VoiceKnowledgeSource' : 'VoiceWorkflow', id, 'DELETE',
      { before: { name: row.name, departmentId: row.departmentId } });
    return { success: true };
  }
}
