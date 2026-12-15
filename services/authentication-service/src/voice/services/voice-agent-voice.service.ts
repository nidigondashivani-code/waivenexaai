import { Injectable } from '@nestjs/common';
import { ilike, paginated, sortArgs } from '../../common/http/pagination.js';
import { AuditService } from '../../foundation/audit/audit.service.js';
import { USER_SUMMARY_SELECT } from '../../foundation/shared/user-summary.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AgentListQueryDto, AgentVoiceConfigDto, AgentVoiceSettingsDto, AgentVoiceTestDto } from '../dto/agent-voice.dto.js';
import { voiceError } from '../exceptions/voice-http.exception.js';
import { DEFAULT_VOICE_SETTINGS } from '../interfaces/voice-provider.interface.js';
import { agentStats, agentView, keyFromDb, readSettings, toUsers, type AgentCallGroup, type AgentRow, type AgentView } from '../utils/views.js';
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
@Injectable()
export class VoiceAgentVoiceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly manager: VoiceProviderManager,
    private readonly library: VoiceLibraryService,
    private readonly profiles: VoiceProfilesService,
    private readonly speech: VoiceSpeechService,
    private readonly audit: AuditService,
  ) {}

  private async agent(organizationId: string, id: string) {
    const agent = await this.prisma.voiceAgent.findFirst({ where: { id, organizationId } });
    if (!agent) throw voiceError(404, 'VOICE_AGENT_NOT_FOUND', 'Voice agent not found.');
    return agent;
  }

  /** Agents with their voice profile and call statistics (`GET /voice/agents`). */
  async list(organizationId: string, q: AgentListQueryDto) {
    const where: Prisma.VoiceAgentWhereInput = { organizationId };
    if (q.status?.length) where.status = { in: q.status };
    if (q.template) where.template = q.template;
    if (q.departmentId) where.departmentId = q.departmentId;
    if (q.voiceProfileId) where.voiceProfileId = q.voiceProfileId;
    if (q.search) where.OR = [{ name: ilike(q.search) }, { role: ilike(q.search) }, { description: ilike(q.search) }, { businessCategory: ilike(q.search) }];
    const [rows, total] = await Promise.all([
      this.prisma.voiceAgent.findMany({
        where,
        orderBy: sortArgs(q, ['name', 'createdAt', 'updatedAt', 'status'] as const, 'updatedAt'),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.voiceAgent.count({ where }),
    ]);
    return paginated(await this.views(organizationId, rows), total, q);
  }

  async get(organizationId: string, agentId: string) {
    const [view] = await this.views(organizationId, [await this.agent(organizationId, agentId)]);
    return view!;
  }

  /** Views for a page of agents: one query per related table, not per agent. */
  private async views(organizationId: string, rows: AgentRow[]): Promise<AgentView[]> {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const distinct = (values: (string | null)[]) => [...new Set(values.filter((v): v is string => !!v))];
    const departmentIds = distinct(rows.map((r) => r.departmentId));
    const profileIds = distinct(rows.map((r) => r.voiceProfileId));
    const userIds = distinct(rows.map((r) => r.createdById));
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const [departments, profiles, users, knowledge, callGroups, todayGroups] = await Promise.all([
      departmentIds.length ? this.prisma.department.findMany({ where: { id: { in: departmentIds }, organizationId }, select: { id: true, name: true } }) : [],
      profileIds.length ? this.prisma.voiceProfile.findMany({ where: { id: { in: profileIds }, organizationId }, select: { id: true, name: true, voice: { select: { name: true } } } }) : [],
      userIds.length ? this.prisma.user.findMany({ where: { id: { in: userIds } }, select: USER_SUMMARY_SELECT }) : [],
      this.prisma.voiceAgentKnowledge.findMany({ where: { agentId: { in: ids } }, select: { agentId: true, sourceId: true } }),
      this.prisma.voiceCall.groupBy({ by: ['agentId', 'status', 'sentiment'], where: { organizationId, agentId: { in: ids } }, _count: { _all: true }, _sum: { durationSec: true } }),
      this.prisma.voiceCall.groupBy({
        by: ['agentId'],
        where: {
          organizationId,
          agentId: { in: ids },
          // When the call started; else when it was queued; else when it was created (as the web app counts).
          OR: [{ startedAt: { gte: startOfDay } }, { startedAt: null, queuedAt: { gte: startOfDay } }, { startedAt: null, queuedAt: null, createdAt: { gte: startOfDay } }],
        },
        _count: { _all: true },
      }),
    ]);
    const departmentById = new Map(departments.map((d) => [d.id, d]));
    const profileById = new Map(profiles.map((p) => [p.id, { id: p.id, name: p.name, voiceName: p.voice?.name ?? null }]));
    const userById = toUsers(users);
    const sourcesByAgent = new Map<string, string[]>();
    for (const k of knowledge) sourcesByAgent.set(k.agentId, [...(sourcesByAgent.get(k.agentId) ?? []), k.sourceId]);
    const groupsByAgent = new Map<string, AgentCallGroup[]>();
    for (const g of callGroups) {
      if (!g.agentId) continue;
      const group: AgentCallGroup = { status: g.status, sentiment: g.sentiment, count: g._count._all, durationSec: g._sum.durationSec ?? 0 };
      groupsByAgent.set(g.agentId, [...(groupsByAgent.get(g.agentId) ?? []), group]);
    }
    const todayByAgent = new Map(todayGroups.map((g) => [g.agentId, g._count._all]));
    return rows.map((r) =>
      agentView(r, {
        department: (r.departmentId && departmentById.get(r.departmentId)) || null,
        voiceProfile: (r.voiceProfileId && profileById.get(r.voiceProfileId)) || null,
        knowledgeSourceIds: sourcesByAgent.get(r.id) ?? [],
        stats: agentStats(groupsByAgent.get(r.id) ?? [], todayByAgent.get(r.id) ?? 0),
        createdBy: r.createdById ? (userById.get(r.createdById) ?? null) : null,
      }),
    );
  }

  async getConfig(organizationId: string, agentId: string) {
    const agent = await this.agent(organizationId, agentId);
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
    const profile = await this.profiles.get(organizationId, agent.voiceProfileId);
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
    let profileId: string | null;
    if (dto.profileId === null) profileId = null;
    else if (dto.profileId) {
      profileId = (await this.profiles.get(caller.organizationId, dto.profileId)).id;
    } else if (dto.voiceId) {
      // The agent's own profile: updated in place when it already has one it owns.
      const voice = await this.resolveVoice(caller.organizationId, dto.voiceId, dto.providerKey);
      const own = agent.voiceProfileId ? await this.prisma.voiceProfile.findFirst({ where: { id: agent.voiceProfileId, organizationId: caller.organizationId } }) : null;
      const ownName = `${agent.name} voice`.slice(0, 80);
      const language = dto.language ?? (agent.languages as { primary?: string } | null)?.primary ?? voice.language;
      if (own && own.name === ownName) {
        profileId = (await this.profiles.update(caller.organizationId, own.id, { voiceId: voice.id, settings: dto.settings, language })).id;
      } else {
        let name = ownName;
        for (let n = 2; await this.prisma.voiceProfile.findFirst({ where: { organizationId: caller.organizationId, name } }); n++) name = `${ownName} ${n}`.slice(0, 80);
        profileId = (
          await this.profiles.create(caller.organizationId, caller.userId, {
            name,
            description: `Voice of the ${agent.name} agent.`,
            voiceId: voice.id,
            language,
            settings: readSettings({ ...DEFAULT_VOICE_SETTINGS, ...(dto.settings ?? {}) }),
            isDefault: false,
          })
        ).id;
      }
    } else if (dto.settings && agent.voiceProfileId) {
      profileId = (await this.profiles.update(caller.organizationId, agent.voiceProfileId, { settings: dto.settings, ...(dto.language ? { language: dto.language } : {}) })).id;
    } else {
      throw voiceError(400, 'VALIDATION_FAILED', 'Give a profileId, a voiceId, or settings to change.');
    }
    if (profileId !== agent.voiceProfileId) {
      await this.prisma.voiceAgent.update({ where: { id: agentId }, data: { voiceProfileId: profileId } });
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
      if (/^[0-9a-f-]{36}$/i.test(voiceId)) throw e;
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
    await this.prisma.voiceAgent.update({ where: { id: agentId }, data: { tests: [...tests, result] as unknown as Prisma.InputJsonValue } });
    return { ...result, text, ...audio };
  }
}
