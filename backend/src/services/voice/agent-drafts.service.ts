import { defaultModel, type VoiceModels } from '#app/services/ai/llm/voice-models.js';
import { buildAgentSystemPrompt, toSpokenText } from '#app/utils/voice/agent-prompt.js';
import { UnitOfWork } from '#app/prisma/unit-of-work.js';
import { AuditService } from '#app/services/audit/audit.service.js';
import { parseDraft } from '#app/dto/voice/agent-draft.js';
import { voiceError } from '#app/services/voice/exceptions/voice-http.exception.js';
import { VoiceAgentsRepository } from '#app/repositories/voice/voice-agents.repository.js';
import { parseSimulation } from '#app/validators/voice/agent-simulation.validator.js';
import { assertCanManage, assertInSector, sectorFor } from '#app/utils/sector-scope.js';
import type { AgentRow } from '#app/helpers/voice/views.js';
import type { Caller } from './voice-speech.service.js';
import { VoiceAgentVoiceService } from './voice-agent-voice.service.js';
import type { PlanAccessService } from '#app/services/billing/plan-access.service.js';

/** What the audit log keeps of an agent: its whole configuration except test results and bookkeeping. */
const snapshot = (a: AgentRow, sourceIds: string[]) => ({
  name: a.name, description: a.description, role: a.role, template: a.template, businessCategory: a.businessCategory,
  departmentId: a.departmentId, voiceProfileId: a.voiceProfileId, workflowId: a.workflowId, personality: a.personality,
  languages: a.languages, knowledge: a.knowledge, knowledgeSourceIds: [...sourceIds].sort(), memory: a.memory,
  workflow: a.workflowConfig, deployment: a.deployment,
});

/** Resources already attached to an agent stay attached, even those the editor could not attach themselves. */
interface Attached { voiceProfileId: string | null; workflowId: string | null; sourceIds: string[] }

/**
 * Creating, configuring, testing and publishing agents. People do this on their own, for their
 * sector: an agent belongs to a department, is created in one of the caller's, and everyone in that
 * department (and the organization owner) can change and publish it.
 */
export class AgentDraftsService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly repo: VoiceAgentsRepository,
    private readonly agents: VoiceAgentVoiceService,
    private readonly audit: AuditService,
    private readonly planAccess?: PlanAccessService,
    private readonly models?: VoiceModels,
  ) {}

  async save({ organizationId, userId }: Caller, input: unknown, id?: string, copied?: Attached) {
    const { knowledge, workflow, ...fields } = parseDraft(input, !id);
    if (!id) await this.planAccess?.assertCanAdd(organizationId, 'agents');
    if (fields.personality?.modelConfig) await this.models?.authorize(organizationId, fields.personality.modelConfig);
    const { sourceIds, ...options } = knowledge ?? {};
    const { workflowId, ...workflowConfig } = workflow ?? {};
    const sources = [...new Set(sourceIds)];
    const { after, before, row } = await this.uow.run(async tx => {
      const missing = (field: string) => voiceError(400, 'VALIDATION_FAILED', 'Unknown organization resource: ' + field);
      const current = id ? await this.repo.findForUpdate(organizationId, id, tx) : null;
      if (id && !current) throw voiceError(404, 'VOICE_AGENT_NOT_FOUND', 'Agent not found.');
      if (current) {
        assertCanManage(current, 'agent');
        if (fields.departmentId !== undefined && fields.departmentId !== current.departmentId) assertInSector(fields.departmentId);
      } else fields.departmentId = sectorFor(fields.departmentId);
      const attached: Attached = copied ?? {
        voiceProfileId: current?.voiceProfileId ?? null, workflowId: current?.workflowId ?? null,
        sourceIds: current ? await this.repo.sourceIds(current.id, tx) : [],
      };
      const { departmentId, voiceProfileId } = fields;
      const newSources = sources.filter(s => !attached.sourceIds.includes(s));
      if (departmentId && !await this.repo.countDepartment(organizationId, departmentId, tx)) throw missing('department');
      if (voiceProfileId && voiceProfileId !== attached.voiceProfileId && !await this.repo.countProfile(organizationId, voiceProfileId, tx)) throw missing('profile');
      if (workflowId && workflowId !== attached.workflowId && !await this.repo.countWorkflow(organizationId, workflowId, tx)) throw missing('workflow');
      if (newSources.length && await this.repo.countKnowledgeSources(organizationId, newSources, tx) !== newSources.length) throw missing('knowledge');
      const saved = (current?.personality ?? {}) as Record<string, unknown>;
      const selected = fields.personality?.modelConfig ?? saved.modelConfig ?? (!current ? defaultModel : undefined);
      const data = {
        ...fields,
        ...((!current || fields.personality) && selected ? { personality: { ...fields.personality, modelConfig: selected } } : {}),
        ...(workflow && { workflowId, workflowConfig }),
        ...(knowledge && { knowledge: options }),
      };
      const row = id
        ? await this.repo.updateInOrganization(organizationId, id, data, tx)
        : await this.repo.create({
            organizationId, createdById: userId, avatar: { kind: 'initials', value: '', color: '#2563eb' },
            personality: {}, languages: {}, knowledge: {}, memory: {}, workflowConfig: {}, deployment: {},
            ...data, name: fields.name!,
          }, tx);
      if (knowledge && (!current ? sources.length > 0 : newSources.length > 0 || sources.length !== attached.sourceIds.length)) {
        await this.repo.replaceKnowledge(row.id, sources, tx);
      }
      return {
        row, after: snapshot(row, knowledge ? sources : attached.sourceIds),
        before: current && snapshot(current, attached.sourceIds),
      };
    });
    await this.audit.record(id ? 'UPDATE' : 'CREATE', {
      module: 'voice', entityType: 'VoiceAgent', entityId: row.id, organizationId, before, after,
    });
    return this.agents.savedView(organizationId, row, after.knowledgeSourceIds, !id);
  }

  /** An agent the caller may change; one that is only shared with them is refused. */
  private async managed(organizationId: string, id: string) {
    const row = await this.repo.findById(organizationId, id);
    if (!row) throw voiceError(404, 'VOICE_AGENT_NOT_FOUND', 'Agent not found.');
    assertCanManage(row, 'agent');
    return row;
  }

  async simulate(organizationId: string, id: string, raw: unknown) {
    const { kind, concurrency = 10 } = parseSimulation(raw);
    await this.managed(organizationId, id);
    const agent = await this.agents.get(organizationId, id);
    const count = kind === 'stress' ? concurrency : 1;
    const start = performance.now();
    const checks = await Promise.all(Array.from({ length: count }, async () => {
      const prompt = buildAgentSystemPrompt({ agent, organizationName: 'Simulation', language: agent.languages.primary,
        ai: { tone: agent.personality.preset, systemPrompt: '', guardrails: [], handoffMessage: '' } });
      const greeting = toSpokenText(agent.personality.greeting || 'Hello, how can I help you?');
      return !!(prompt && greeting && agent.voiceProfile);
    }));
    const elapsed = performance.now() - start;
    const score = Math.round(100 * checks.filter(Boolean).length / count);
    const result = {
      kind, score, status: score === 100 ? 'passed' : 'warning', ranAt: new Date().toISOString(),
      notes: ['Simulation checks prompt preparation and voice configuration only. No external calls or live audio.',
        ...(!score ? ['Choose a voice profile.'] : [])],
      metrics: [{ label: 'Simulated sessions', value: String(count) }, { label: 'Prompt preparation', value: elapsed.toFixed(1) + ' ms' }],
      ...(kind === 'conversation' && { transcript: [
        { speaker: 'customer', text: 'Hello' }, { speaker: 'agent', text: agent.personality.greeting || 'Hello, how can I help you?' },
      ] }),
    };
    const tests = agent.tests.filter(t => !t || typeof t !== 'object' || Array.isArray(t) || t.kind !== kind);
    await this.repo.updateInOrganization(organizationId, id, { tests: [...tests, result] });
    await this.audit.record('UPDATE', { module: 'voice', entityType: 'VoiceAgent', entityId: id, organizationId, after: { test: kind, result: result.status, score } });
    return result;
  }

  async readiness(organizationId: string, id: string) {
    const a = await this.agents.get(organizationId, id);
    const channels = a.deployment.channels;
    const check = (key: string, label: string, step: number, required: boolean, ok: boolean, hint: string) =>
      ({ key, label, step, required, ok, hint });
    const items = [
      check('name', 'Name', 1, true, a.name.trim().length >= 2, 'Give the agent a name.'),
      check('department', 'Department', 1, false, !!a.departmentId, 'Assign the agent to a department so its team can work with it.'),
      check('voiceProfile', 'Voice profile', 2, true, !!a.voiceProfile && a.voiceProfile.enabled !== false,
        a.voiceProfile ? 'The organization owner switched this voice off: choose another one.' : 'Choose how the agent sounds.'),
      check('greeting', 'Greeting', 3, false, !!a.personality.greeting.trim(), 'Callers hear the greeting first.'),
      check('instructions', 'Custom instructions', 3, true, a.personality.preset !== 'custom' || !!a.personality.instructions.trim(), 'Custom personalities need instructions.'),
      check('primaryLanguage', 'Primary language', 4, true, !!a.languages.primary, 'Choose the main language.'),
      check('knowledge', 'Knowledge source', 5, false, !!a.knowledge.sourceIds.length, 'Link a knowledge source.'),
      check('workflow', 'Workflow', 7, false, !!a.workflow.workflowId, 'A workflow lets the agent take actions.'),
      check('channel', 'Deployment channel', 8, true, !!channels.length, 'Choose at least one channel.'),
      check('phoneNumber', 'Phone number', 8, channels.includes('phone'), !channels.includes('phone') ||
        /^[+0-9][0-9 ()-]{6,24}$/.test(a.deployment.phoneNumber ?? ''), 'The phone channel needs a number.'),
      check('websiteDomain', 'Website domain', 8, false, !channels.includes('website') || !!a.deployment.websiteDomain, 'Where the website widget runs.'),
      check('test', 'Passed test', 9, false, a.tests.some(t => t && typeof t === 'object' && !Array.isArray(t) && t.status === 'passed'), 'Run a simulation before going live.'),
    ];
    const missing = items.filter(i => i.required && !i.ok).map(i => i.label);
    return { items, missing, warnings: items.filter(i => !i.required && !i.ok).map(i => i.label), ready: !missing.length };
  }

  async changeStatus(organizationId: string, id: string, publish: boolean) {
    const row = await this.managed(organizationId, id);
    if (publish) {
      if (!row.enabled) throw voiceError(403, 'AGENT_DISABLED', 'The organization owner switched this agent off. Ask them to switch it on again.');
      const { ready, missing } = await this.readiness(organizationId, id);
      if (!ready) throw voiceError(400, 'AGENT_NOT_READY', 'Missing: ' + missing.join(', '));
    } else if (row.status !== 'PUBLISHED') {
      throw voiceError(400, 'AGENT_NOT_PUBLISHED', 'Only published agents can be paused.');
    }
    const result = await this.repo.updateIfUnchanged(organizationId, id, row.updatedAt,
      publish ? { status: 'PUBLISHED', version: { increment: 1 }, publishedAt: new Date(), wizardStep: 10 } : { status: 'PAUSED' },
    );
    if (!result.count) throw voiceError(409, 'AGENT_CHANGED', 'Reload the agent and try again.');
    await this.audit.record('UPDATE', { module: 'voice', entityType: 'VoiceAgent', entityId: id, organizationId,
      before: { status: row.status }, after: { status: publish ? 'PUBLISHED' : 'PAUSED' } });
    return this.agents.get(organizationId, id);
  }

  async duplicate(caller: Caller, id: string) {
    const a = await this.agents.get(caller.organizationId, id);
    return this.save(caller, {
      // A shared agent is copied into the caller's own department.
      departmentId: a.canEdit ? a.departmentId : null,
      name: a.name.slice(0, 93) + ' (copy)', template: a.template, description: a.description, role: a.role,
      businessCategory: a.businessCategory, voiceProfileId: a.voiceProfileId,
      ...(a.avatar.kind ? { avatar: a.avatar } : {}), personality: a.personality, languages: a.languages,
      knowledge: a.knowledge, memory: a.memory, workflow: a.workflow, deployment: a.deployment,
    }, undefined, { voiceProfileId: a.voiceProfileId, workflowId: a.workflow.workflowId, sourceIds: a.knowledge.sourceIds });
  }

  async remove(organizationId: string, id: string) {
    const row = await this.managed(organizationId, id);
    const result = await this.repo.deleteInOrganization(organizationId, id);
    if (!result.count) throw voiceError(404, 'VOICE_AGENT_NOT_FOUND', 'Agent not found.');
    await this.audit.record('DELETE', { module: 'voice', entityType: 'VoiceAgent', entityId: id, organizationId, before: { name: row.name, departmentId: row.departmentId, status: row.status } });
    return { success: true };
  }
}
