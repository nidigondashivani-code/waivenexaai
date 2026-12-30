import { paginated } from '#app/dto/common/pagination.js';
import { AuditService } from '#app/services/audit/audit.service.js';
import type { Prisma } from '#app/prisma/generated/prisma/client.js';
import type { AgentListQueryDto, AgentVoiceConfigDto, AgentVoiceSettingsDto, AgentVoiceTestDto } from '#app/dto/voice/agent-voice.dto.js';
import { voiceError } from '#app/services/voice/exceptions/voice-http.exception.js';
import { VoiceAgentsRepository } from '#app/repositories/voice/voice-agents.repository.js';
import { DEFAULT_VOICE_SETTINGS } from '#app/interfaces/voice/voice-provider.interface.js';
import { agentStats, agentView, keyFromDb, readSettings, toUsers, type AgentCallGroup, type AgentRow, type AgentView } from '#app/helpers/voice/views.js';
import { assertCanManage, canManage } from '#app/utils/sector-scope.js';
import { HttpException } from '#app/utils/http-exceptions.js';
import { VoiceLibraryService } from './voice-library.service.js';
import { VoiceProfilesService } from './voice-profiles.service.js';
import { VoiceProviderManager } from './voice-provider-manager.service.js';
import { VoiceSpeechService, type Caller } from './voice-speech.service.js';

const MODULE = 'voice';
const TEST_FALLBACK = 'Hello! Thanks for calling. How can I help you today?';

interface AgentTestResult {
  kind: 'voice' | 'conversation' | 'stress';
  status: 'passed' | 'warning' | 'failed';
  score: number;
  ranAt: string;
  metrics: { label: string; value: string }[];
  notes: string[];
}

/**
 * Voice side of voice agents (AI voice employees): the agent directory with each agent's voice,
 * which provider, voice and settings an agent speaks with, previews, speech generation and the
 * voice test. Usage is attributed to the agent.
 */
export class VoiceAgentVoiceService {
  constructor(
    private readonly agents: VoiceAgentsRepository,
    private readonly manager: VoiceProviderManager,
    private readonly library: VoiceLibraryService,
    private readonly profiles: VoiceProfilesService,
    private readonly speech: VoiceSpeechService,
    private readonly audit: AuditService,
  ) {}

  private async agent(organizationId: string, id: string) {
    const agent = await this.agents.findById(organizationId, id);
    if (!agent) throw voiceError(404, 'VOICE_AGENT_NOT_FOUND', 'Voice agent not found.');
    return agent;
  }

  /** Agents with their voice profile and call statistics (`GET /voice/agents`). */
  async list(organizationId: string, q: AgentListQueryDto) {
    const [rows, total] = await this.agents.findPage(organizationId, q);
    return paginated(await this.views(organizationId, rows), total, q);
  }

  async get(organizationId: string, agentId: string) {
    const [view] = await this.views(organizationId, [await this.agent(organizationId, agentId)]);
    return view!;
  }

  // A committed draft has already passed the organization and sector checks in save().
  async savedView(organizationId: string, row: AgentRow, sources: string[], created: boolean) {
    const [view] = await this.views(organizationId, [row], { sources, created });
    return view!;
  }

  async options(organizationId: string, q: AgentListQueryDto) {
    return { items: await this.agents.options(organizationId, q) };
  }

  private async statistics(organizationId: string, ids: string[]) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const [callGroups, todayGroups] = await Promise.all([
      this.agents.callGroups(organizationId, ids),
      this.agents.callsSince(organizationId, ids, startOfDay),
    ]);
    const groupsByAgent = new Map<string, AgentCallGroup[]>();
    for (const g of callGroups) {
      if (!g.agentId) continue;
      const group: AgentCallGroup = { status: g.status, sentiment: g.sentiment, count: g._count._all, durationSec: g._sum.durationSec ?? 0 };
      groupsByAgent.set(g.agentId, [...(groupsByAgent.get(g.agentId) ?? []), group]);
    }
    const todayByAgent = new Map(todayGroups.map((g) => [g.agentId, g._count._all]));
    return (id: string) => agentStats(groupsByAgent.get(id) ?? [], todayByAgent.get(id) ?? 0);
  }

  async summary(organizationId: string) {
    let cursor: string | undefined;
    let total = 0, live = 0, callsToday = 0, success = 0, called = 0, csat = 0, rated = 0;
    for (;;) {
      const rows = await this.agents.summaryPage(organizationId, cursor);
      if (!rows.length) break;
      const stats = await this.statistics(organizationId, rows.map(r => r.id));
      for (const row of rows) {
        total++;
        if (row.status === 'PUBLISHED') live++;
        const s = stats(row.id);
        callsToday += s.callsToday;
        if (s.totalCalls) { success += s.successRate; called++; }
        if (s.csat) { csat += s.csat; rated++; }
      }
      if (rows.length < 500) break;
      cursor = rows[rows.length - 1]!.id;
    }
    return { total, live, callsToday, called, success: called ? success / called : 0, csat: rated ? csat / rated : 0 };
  }

  /** Views for a page of agents: one query per related table, not per agent. */
  private async views(organizationId: string, rows: AgentRow[], saved?: { sources: string[]; created: boolean }): Promise<AgentView[]> {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const distinct = (values: (string | null)[]) => [...new Set(values.filter((v): v is string => !!v))];
    const departmentIds = distinct(rows.map((r) => r.departmentId));
    const profileIds = distinct(rows.map((r) => r.voiceProfileId));
    const userIds = distinct(rows.map((r) => r.createdById));
    const [departments, profiles, users, knowledge, statistics] = await Promise.all([
      departmentIds.length ? this.agents.departments(organizationId, departmentIds) : [],
      profileIds.length ? this.agents.profileNames(organizationId, profileIds) : [],
      userIds.length ? this.agents.userSummaries(userIds) : [],
      saved ? [] : this.agents.knowledgeLinks(ids),
      saved?.created ? () => agentStats([], 0) : this.statistics(organizationId, ids),
    ]);
    const departmentById = new Map(departments.map((d) => [d.id, d]));
    const profileById = new Map(profiles.map((p) => [p.id, { id: p.id, name: p.name, voiceName: p.voice?.name ?? null, enabled: p.enabled !== false && p.voice?.clone?.enabled !== false }]));
    const userById = toUsers(users);
    const sourcesByAgent = new Map<string, string[]>();
    for (const k of knowledge) sourcesByAgent.set(k.agentId, [...(sourcesByAgent.get(k.agentId) ?? []), k.sourceId]);
    return rows.map((r) =>
      agentView(r, {
        department: (r.departmentId && departmentById.get(r.departmentId)) || null,
        voiceProfile: (r.voiceProfileId && profileById.get(r.voiceProfileId)) || null,
        knowledgeSourceIds: saved?.sources ?? sourcesByAgent.get(r.id) ?? [],
        stats: statistics(r.id),
        createdBy: r.createdById ? (userById.get(r.createdById) ?? null) : null,
        canEdit: canManage(r),
      }),
    );
  }

  async getConfig(organizationId: string, agentId: string, requireEnabled = false) {
    const agent = await this.agent(organizationId, agentId);
    if (requireEnabled && !agent.enabled) throw voiceError(409, 'VOICE_AGENT_DISABLED', 'This agent is disabled.');
    if (!agent.voiceProfileId) {
      const provider = await this.manager.defaultRow(organizationId).catch(() => null);
      return {
        agentId,
        agentName: agent.name,
        ready: false,
        reason: 'Choose a voice for this agent.',
        provider: provider ? { id: provider.id, key: keyFromDb(provider.key), name: provider.name, mode: this.manager.isLive(provider) ? 'live' : 'demo' } : null,
        profile: null,
        voice: null,
        settings: DEFAULT_VOICE_SETTINGS,
        language: (agent.languages as { primary?: string } | null)?.primary ?? 'en-US',
      };
    }
    const profile = await this.profiles.ofAgent(organizationId, agent.voiceProfileId);
    const provider = await this.manager.findRow(organizationId, profile.providerId);
    const live = this.manager.isLive(provider);
    return {
      agentId,
      agentName: agent.name,
      ready: live,
      reason: live ? null : `${provider.name} is not connected: the agent speaks with a browser preview until an API key is added.`,
      provider: { id: provider.id, key: keyFromDb(provider.key), name: provider.name, mode: live ? 'live' : 'demo' },
      profile,
      voice: profile.voice,
      settings: profile.settings,
      language: profile.language,
    };
  }

  async setConfig(caller: Caller, agentId: string, dto: AgentVoiceConfigDto) {
    const agent = await this.agent(caller.organizationId, agentId);
    assertCanManage(agent, 'agent');
    let profileId: string | null;
    if (dto.profileId === null) profileId = null;
    else if (dto.profileId) {
      const profile = await this.profiles.get(caller.organizationId, dto.profileId);
      if (!profile.enabled) throw voiceError(409, 'VOICE_PROFILE_DISABLED', 'The organization owner switched this voice off. Choose another one.');
      profileId = profile.id;
    } else if (dto.voiceId) {
      // The agent's own profile: updated in place when it already has one it owns.
      const voice = await this.resolveVoice(caller.organizationId, dto.voiceId, dto.providerKey);
      const own = agent.voiceProfileId ? await this.agents.findProfile(caller.organizationId, agent.voiceProfileId) : null;
      const ownName = `${agent.name} voice`.slice(0, 80);
      const language = dto.language ?? (agent.languages as { primary?: string } | null)?.primary ?? voice.language;
      if (own && own.name === ownName) {
        profileId = (await this.profiles.update(caller.organizationId, own.id, { voiceId: voice.id, settings: dto.settings, language })).id;
      } else {
        let name = ownName;
        for (let n = 2; await this.agents.profileNameTaken(caller.organizationId, name); n++) name = `${ownName} ${n}`.slice(0, 80);
        profileId = (
          await this.profiles.create(caller.organizationId, caller.userId, {
            name,
            description: `Voice of the ${agent.name} agent.`,
            voiceId: voice.id,
            language,
            settings: readSettings({ ...DEFAULT_VOICE_SETTINGS, ...(dto.settings ?? {}) }),
            departmentId: agent.departmentId,
          })
        ).id;
      }
    } else if (dto.settings && agent.voiceProfileId) {
      profileId = (await this.profiles.update(caller.organizationId, agent.voiceProfileId, { settings: dto.settings, ...(dto.language ? { language: dto.language } : {}) })).id;
    } else {
      throw voiceError(400, 'VALIDATION_FAILED', 'Give a profileId, a voiceId, or settings to change.');
    }
    if (profileId !== agent.voiceProfileId) {
      await this.agents.update(agentId, { voiceProfileId: profileId });
      await this.audit.record('UPDATE', {
        module: MODULE,
        entityType: 'VoiceAgent',
        entityId: agentId,
        before: { voiceProfileId: agent.voiceProfileId },
        after: { voiceProfileId: profileId },
        organizationId: caller.organizationId,
      });
    }
    return this.getConfig(caller.organizationId, agentId);
  }

  /**
   * `POST voice/settings`: set an agent's voice and settings in one call. Returns a row shaped like
   * the `agent_voice_settings` database view.
   */
  async applySettings(caller: Caller, dto: AgentVoiceSettingsDto) {
    const settings = Object.fromEntries(
      Object.entries({ stability: dto.stability, similarity: dto.similarityBoost, style: dto.style, speed: dto.speed, speakerBoost: dto.speakerBoost }).filter(([, v]) => v !== undefined),
    );
    const config = await this.setConfig(caller, dto.agentId, {
      profileId: dto.profileId,
      voiceId: dto.voiceId,
      providerKey: dto.providerKey,
      settings: Object.keys(settings).length ? settings : undefined,
      language: dto.language,
    });
    const s = config.settings;
    return {
      id: dto.agentId,
      agentId: dto.agentId,
      agentName: config.agentName,
      profileId: config.profile?.id ?? null,
      voiceId: config.voice?.id ?? null,
      voiceName: config.voice?.name ?? null,
      provider: config.provider?.key ?? null,
      providerVoiceId: config.profile?.providerVoiceId ?? null,
      language: config.language,
      stability: s.stability,
      similarityBoost: s.similarity,
      style: s.style,
      speakingSpeed: s.speed,
      speakerBoost: s.speakerBoost,
      ready: config.ready,
      reason: config.reason,
    };
  }

  /** A library voice from a library id or a provider voice id (synced into the library if needed). */
  private async resolveVoice(organizationId: string, voiceId: string, providerKey?: string) {
    try {
      return await this.library.findRow(organizationId, voiceId);
    } catch (e) {
      if (/^[0-9a-f-]{36}$/i.test(voiceId) || !(e instanceof HttpException) || (e.getResponse() as { code?: string }).code !== 'VOICE_NOT_FOUND') throw e;
      const row = providerKey ? await this.manager.findByIdOrKey(organizationId, providerKey) : await this.manager.defaultRow(organizationId);
      if (!this.manager.isLive(row)) throw e;
      const { value } = await this.manager.execute(row, 'voices.get', (p) => p.getVoice(voiceId));
      const voice = await this.library.upsertProviderVoice(row, value);
      return { ...voice, provider: row };
    }
  }

  /** Speaks a sample with the agent's voice and records the result as the agent's latest voice test. */
  async test(caller: Caller, agentId: string, dto: AgentVoiceTestDto) {
    const agent = await this.agent(caller.organizationId, agentId);
    assertCanManage(agent, 'agent');
    const greeting = (agent.personality as { greeting?: string } | null)?.greeting?.trim();
    const text = dto.text?.trim() || greeting || TEST_FALLBACK;
    const ranAt = new Date().toISOString();
    let result: AgentTestResult;
    let audio: { audioUrl: string | null; mode: 'provider' | 'simulated'; note: string | null } = { audioUrl: null, mode: 'simulated', note: null };
    try {
      const r = await this.speech.speech(caller, { text, agentId });
      audio = { audioUrl: r.audioUrl, mode: r.mode, note: r.note };
      const live = r.mode === 'provider';
      const fast = r.latencyMs < 1500;
      result = {
        kind: 'voice',
        status: !live ? 'warning' : fast ? 'passed' : 'warning',
        score: !live ? 60 : fast ? 100 : 80,
        ranAt,
        metrics: [
          { label: 'Provider', value: r.providerKey },
          { label: 'Voice', value: r.voice.name },
          { label: 'Mode', value: live ? 'Live' : 'Simulated' },
          { label: 'Latency', value: live ? `${r.latencyMs} ms` : '—' },
          { label: 'Characters', value: String(r.characters) },
        ],
        notes: [...(r.note ? [r.note] : []), ...(live && !fast ? ['First audio took over 1.5 s: consider a low-latency model (Flash v2.5) for calls.'] : [])],
      };
    } catch (e) {
      const body = (e as { getResponse?: () => unknown }).getResponse?.() as { message?: string } | undefined;
      result = { kind: 'voice', status: 'failed', score: 0, ranAt, metrics: [], notes: [body?.message ?? (e as Error).message] };
    }
    const tests = (Array.isArray(agent.tests) ? (agent.tests as unknown as AgentTestResult[]) : []).filter((t) => t.kind !== 'voice');
    await this.agents.update(agentId, { tests: [...tests, result] as unknown as Prisma.InputJsonValue });
    await this.audit.record('UPDATE', {
      module: MODULE, entityType: 'VoiceAgent', entityId: agentId, organizationId: caller.organizationId,
      after: { test: 'voice', result: result.status, score: result.score },
    });
    return { ...result, text, ...audio };
  }
}
