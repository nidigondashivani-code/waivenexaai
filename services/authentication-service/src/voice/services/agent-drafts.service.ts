import { buildAgentSystemPrompt, toSpokenText } from '../utils/agent-prompt.js';
import { z } from 'zod';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../../foundation/audit/audit.service.js';
import { parseDraft } from '../dto/agent-draft.js';
import { voiceError } from '../exceptions/voice-http.exception.js';
import type { Caller } from './voice-speech.service.js';
import { VoiceAgentVoiceService } from './voice-agent-voice.service.js';

@Injectable()
export class AgentDraftsService {
  constructor(
    private readonly db: PrismaService,
    private readonly agents: VoiceAgentVoiceService,
    private readonly audit: AuditService,
  ) {}

  async save({ organizationId, userId }: Caller, input: unknown, id?: string) {
    const { knowledge, workflow, ...fields } = parseDraft(input, !id);
    const { sourceIds, ...options } = knowledge ?? {};
    const { workflowId, ...workflowConfig } = workflow ?? {};
    const sources = [...new Set(sourceIds)];
    const agent = await this.db.$transaction(async tx => {
      const missing = (field: string) => voiceError(400, 'VALIDATION_FAILED', 'Unknown organization resource: ' + field);
      if (id && !await tx.voiceAgent.findFirst({ where: { id, organizationId }, select: { id: true } })) {
        throw voiceError(404, 'VOICE_AGENT_NOT_FOUND', 'Agent not found.');
      }
      const { departmentId, voiceProfileId } = fields;
      if (departmentId && !await tx.department.count({ where: { id: departmentId, organizationId } })) throw missing('department');
      if (voiceProfileId && !await tx.voiceProfile.count({ where: { id: voiceProfileId, organizationId } })) throw missing('profile');
      if (workflowId && !await tx.voiceWorkflow.count({ where: { id: workflowId, organizationId } })) throw missing('workflow');
      if (sources.length && await tx.voiceKnowledgeSource.count({ where: { organizationId, id: { in: sources } } }) !== sources.length) throw missing('knowledge');
      const data = {
        ...fields,
        ...(workflow && { workflowId, workflowConfig }),
        ...(knowledge && { knowledge: options }),
      };
      const row = id
        ? await tx.voiceAgent.update({ where: { id, organizationId }, data })
        : await tx.voiceAgent.create({ data: {
            organizationId, createdById: userId, avatar: { kind: 'initials', value: '', color: '#2563eb' },
            personality: {}, languages: {}, knowledge: {}, memory: {}, workflowConfig: {}, deployment: {},
            ...data, name: fields.name!,
          } });
      if (knowledge) {
        await tx.voiceAgentKnowledge.deleteMany({ where: { agentId: row.id } });
        if (sources.length) await tx.voiceAgentKnowledge.createMany({ data: sources.map(sourceId => ({ agentId: row.id, sourceId })) });
      }
      return row;
    });
    await this.audit.record(id ? 'UPDATE' : 'CREATE', {
      module: 'voice', entityType: 'VoiceAgent', entityId: agent.id, organizationId, after: { name: agent.name },
    });
    return this.agents.get(organizationId, agent.id);
  }

  async simulate(organizationId: string, id: string, raw: unknown) {
    const parsed = z.strictObject({ kind: z.enum(['voice','conversation','stress']),
      concurrency: z.union([z.literal(10),z.literal(50),z.literal(100)]).optional() }).safeParse(raw);
    if (!parsed.success) throw voiceError(400, 'VALIDATION_FAILED', 'Invalid simulation options.');
    const { kind, concurrency = 10 } = parsed.data;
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
    await this.db.voiceAgent.update({ where: { organizationId, id }, data: { tests: [...tests, result] } });
    return result;
  }

  async readiness(organizationId: string, id: string) {
    const a = await this.agents.get(organizationId, id);
    const channels = a.deployment.channels;
    const check = (key: string, label: string, step: number, required: boolean, ok: boolean, hint: string) =>
      ({ key, label, step, required, ok, hint });
    const items = [
      check('name', 'Name', 1, true, a.name.trim().length >= 2, 'Give the agent a name.'),
      check('voiceProfile', 'Voice profile', 2, true, !!a.voiceProfile, 'Choose how the agent sounds.'),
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
    const row = await this.db.voiceAgent.findFirst({ where: { organizationId, id }, select: { status: true, updatedAt: true } });
    if (!row) throw voiceError(404, 'VOICE_AGENT_NOT_FOUND', 'Agent not found.');
    if (publish) {
      const { ready, missing } = await this.readiness(organizationId, id);
      if (!ready) throw voiceError(400, 'AGENT_NOT_READY', 'Missing: ' + missing.join(', '));
    } else if (row.status !== 'PUBLISHED') {
      throw voiceError(400, 'AGENT_NOT_PUBLISHED', 'Only published agents can be paused.');
    }
    const result = await this.db.voiceAgent.updateMany({
      where: { organizationId, id, updatedAt: row.updatedAt },
      data: publish ? { status: 'PUBLISHED', version: { increment: 1 }, publishedAt: new Date(), wizardStep: 10 } : { status: 'PAUSED' },
    });
    if (!result.count) throw voiceError(409, 'AGENT_CHANGED', 'Reload the agent and try again.');
    await this.audit.record('UPDATE', { module: 'voice', entityType: 'VoiceAgent', entityId: id, organizationId,
      before: { status: row.status }, after: { status: publish ? 'PUBLISHED' : 'PAUSED' } });
    return this.agents.get(organizationId, id);
  }

  async duplicate(caller: Caller, id: string) {
    const a = await this.agents.get(caller.organizationId, id);
    return this.save(caller, {
      name: a.name.slice(0, 93) + ' (copy)', template: a.template, description: a.description, role: a.role,
      departmentId: a.departmentId, businessCategory: a.businessCategory, voiceProfileId: a.voiceProfileId,
      ...(a.avatar.kind ? { avatar: a.avatar } : {}), personality: a.personality, languages: a.languages,
      knowledge: a.knowledge, memory: a.memory, workflow: a.workflow, deployment: a.deployment,
    });
  }

  async remove(organizationId: string, id: string) {
    const result = await this.db.voiceAgent.deleteMany({ where: { organizationId, id } });
    if (!result.count) throw voiceError(404, 'VOICE_AGENT_NOT_FOUND', 'Agent not found.');
    await this.audit.record('DELETE', { module: 'voice', entityType: 'VoiceAgent', entityId: id, organizationId });
    return { success: true };
  }
}
