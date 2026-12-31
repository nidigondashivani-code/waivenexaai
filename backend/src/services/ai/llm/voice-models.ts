import { setTimeout as wait } from 'node:timers/promises';
import { z } from 'zod';
import type { PrismaService } from '#app/prisma/prisma.service.js';
import { voiceError } from '#app/services/voice/exceptions/voice-http.exception.js';
import { LlmError, type ChatReply, type ChatRequest, type LlmProvider } from './llm-provider.interface.js';

const production = ['llama3.1:8b', 'deepseek-r1:7b', 'qwen2.5:14b'] as const;
export const lightweight = ['llama3.2:3b', 'qwen2.5:3b', 'deepseek-r1:1.5b'] as const;
export const development = process.env.NODE_ENV === 'development' && process.env.VOICE_DEV_MODELS === 'true';
export const modelId = z.enum([...production, ...lightweight]);
export const analysisModel = development ? lightweight[2] : production[1];
export const modelConfig = z.strictObject({
  model: modelId,
  fallback: modelId.nullable(),
  temperature: z.number().min(0).max(1),
  maxTokens: z.int().min(16).max(400),
  context: z.int().min(1024).max(8192),
}).refine(x => x.model !== x.fallback);
export const defaultModel: ModelConfig = development
  ? { model: lightweight[0], fallback: null, temperature: 0.3, maxTokens: 96, context: 2048 }
  : { model: production[0], fallback: null, temperature: 0.4, maxTokens: 160, context: 4096 };
export type ModelConfig = z.infer<typeof modelConfig>;
export type VoiceScope = { organizationId: string; agentId: string; config: ModelConfig };
const policy = z.union([
  z.strictObject({ id: modelId, enabled: z.boolean(), plans: z.array(z.string().regex(/^[a-z0-9_-]{1,60}$/i)).max(30) }),
  z.strictObject({ id: modelId, enabled: z.boolean(), organizationId: z.uuid(), dailyLimit: z.int().positive().max(1000000).nullable() }),
]);
const today = () => new Date(new Date().toISOString().slice(0,10));
type Health = { installed: string[] | null; loaded: { name: string; bytes: number; vram: number }[] };

export class VoiceModels {
  private cache?: { until: number; value: Promise<Health> };
  private active = 0;
  private readonly pending = new Set<string>();
  private readonly failures = new Map<string, number>();
  private readonly capacity = Math.max(1, Math.min(16, Math.floor(Number(process.env.VOICE_LLM_CONCURRENCY) || 1)));
  constructor(private readonly db: PrismaService, private readonly origin: string, private readonly enabled: boolean) {}

  private health() {
    if (this.cache && this.cache.until > Date.now()) return this.cache.value;
    const read = async (path: string) => {
      if (!this.enabled) return null;
      try {
        const res = await fetch(this.origin + path, { signal: AbortSignal.timeout(1800), redirect: 'error' });
        if (!res.ok) return null;
        const data = await res.json() as { models: { name: string; size?: number; size_vram?: number }[] };
        return data.models.map(m => ({ name: m.name, bytes: m.size ?? 0, vram: m.size_vram ?? 0 }));
      } catch { return null; }
    };
    const value = Promise.all([read('/api/tags'), read('/api/ps')]).then(([tags, loaded]) =>
      ({ installed: tags?.map(m => m.name) ?? null, loaded: loaded ?? [] }));
    this.cache = { until: Date.now() + 10000, value };
    return value;
  }

  private async rules(organizationId?: string) {
    const [rows, sub] = await Promise.all([
      this.db.voiceModel.findMany({ where: development ? {} : { id: { in: [...production] } }, orderBy: { name: 'asc' }, include: { policies: { where: { organizationId: organizationId ?? '00000000-0000-0000-0000-000000000000' } } } }),
      organizationId ? this.db.subscription.findUnique({ where: { organizationId }, select: { planKey: true } }) : null,
    ]);
    return rows.map(({ policies, ...row }) => ({
      ...row, allowed: row.enabled && (!row.plans.length || row.plans.includes(sub?.planKey ?? 'free')) && policies[0]?.enabled !== false,
      override: policies[0]?.enabled ?? true, dailyLimit: policies[0]?.dailyLimit ?? null,
    }));
  }

  async list(organizationId?: string, admin = false) {
    if (!admin && !organizationId) throw voiceError(403, 'MODEL_SCOPE', 'Organization required.');
    const [rules, health, stats] = await Promise.all([
      this.rules(organizationId), this.health(),
      this.db.voiceInference.groupBy({ by: ['modelId','status','fallback'], where: { organizationId, createdAt: { gte: today() } },
        _count: true, _sum: { inputTokens: true, outputTokens: true }, _avg: { latencyMs: true, firstMs: true } }),
    ]);
    return rules.filter(r => admin || r.allowed).map(r => {
      const items = stats.filter(s => s.modelId === r.id);
      const count = items.reduce((n,s) => n + s._count, 0);
      const ok = items.filter(s => s.status === 'ok');
      const successes = ok.reduce((n,s) => n + s._count, 0);
      const loaded = health.loaded.find(m => m.name === r.id);
      return {
        id: r.id, name: r.name, dailyLimit: r.dailyLimit, count,
        maxContext: development ? 2048 : 8192, maxTokens: development ? 128 : 400,
        status: !this.enabled || !health.installed ? 'Unavailable' : !health.installed.includes(r.id) ? 'Not installed' :
          this.pending.has(r.id) && !loaded ? 'Loading' : (this.failures.get(r.id) ?? 0) > Date.now() ? 'Error' :
          loaded ? 'Available' : 'Installed',
        errors: items.filter(s => !['ok','running'].includes(s.status)).reduce((n,s) => n+s._count,0),
        fallbacks: items.filter(s => s.fallback).reduce((n,s) => n+s._count,0),
        tokens: items.reduce((n,s) => n+(s._sum.inputTokens ?? 0)+(s._sum.outputTokens ?? 0),0),
        latency: successes ? Math.round(ok.reduce((n,s) => n+s._count*(s._avg.latencyMs ?? 0),0)/successes) : null,
        ...(admin && { enabled: organizationId ? r.override : r.enabled, plans: r.plans, allowed: r.allowed,
          active: this.active, capacity: this.capacity, memory: loaded?.bytes ?? null, vram: loaded?.vram ?? null }),
      };
    });
  }

  async change(body: unknown, actorId: string) {
    const result = policy.safeParse(body);
    if (!result.success) throw voiceError(400,'MODEL_POLICY','Invalid model policy.');
    const change = result.data;
    if (!development && lightweight.some(id => id === change.id))
      throw voiceError(403, 'MODEL_SCOPE', 'Development models are disabled.');
    await this.db.$transaction(async tx => {
      if ('organizationId' in change) {
        const key = { modelId: change.id, organizationId: change.organizationId };
        const data = { enabled: change.enabled, dailyLimit: change.dailyLimit };
        await tx.voiceModelAccess.upsert({ where: { organizationId_modelId: key }, create: { ...key, ...data }, update: data });
      } else {
        await tx.voiceModel.update({ where: { id: change.id }, data: { enabled: change.enabled, plans: change.plans } });
      }
      await tx.voicePolicyAudit.create({ data: { actorId, change } });
    });
    return { success: true };
  }

  async authorize(organizationId: string, config: ModelConfig) {
    const rules = await this.rules(organizationId);
    for (const id of [config.model, config.fallback]) {
      if (id && !rules.some(r => r.id === id && r.allowed))
        throw voiceError(403, 'MODEL_ACCESS', 'This model is unavailable for your organization. Select another model.');
    }
  }

  private async reserve(scope: VoiceScope, id: string) {
    const { organizationId, agentId } = scope;
    const rule = (await this.rules(organizationId)).find(r => r.id === id && r.allowed);
    if (!rule) throw new LlmError('DISABLED','Model access is disabled.',403);
    return this.db.$transaction(async tx => {
      if (rule.dailyLimit) {
        await tx.$queryRaw`SELECT "modelId" FROM voice_model_access WHERE "organizationId"=${organizationId}::uuid AND "modelId"=${id} FOR UPDATE`;
        const used = await tx.voiceInference.count({ where: { organizationId, modelId: id, createdAt: { gte: today() } } });
        if (used >= rule.dailyLimit) throw new LlmError('DISABLED','Daily model request limit reached.',429);
      }
      return tx.voiceInference.create({ data: { organizationId, agentId, modelId: id, status: 'running', fallback: id !== scope.config.model } });
    });
  }

  async *run(request: ChatRequest, scope: VoiceScope, provider: (id: string) => LlmProvider, stream: boolean): AsyncGenerator<string, ChatReply, void> {
    if (this.active >= this.capacity) throw new LlmError('UPSTREAM','Model capacity reached. Try again shortly.',429);
    this.active++;
    try {
      const { model, fallback } = scope.config;
      const retry = !fallback && process.env.VOICE_LLM_RETRIES === '1';
      for (const [index, id] of [model, retry ? model : fallback].entries()) {
        if (!id) break;
        if (request.signal?.aborted) throw new LlmError('CANCELLED','Cancelled.',499);
        const row = await this.reserve(scope, id);
        this.pending.add(id);
        const start = Date.now();
        let firstMs: number | null = null;
        let reply: ChatReply | undefined;
        let status = 'CANCELLED';
        try {
          const client = provider(id);
          if (stream) {
            const iterator = client.chatStream(request);
            try {
              while (true) {
                const next = await iterator.next();
                if (next.done) { reply = next.value; break; }
                firstMs ??= Date.now() - start;
                yield next.value;
              }
            } finally { if (!reply) await iterator.return(undefined as never); }
          } else reply = await client.chat(request);
          status = 'ok';
          return reply;
        } catch (e) {
          status = e instanceof LlmError ? e.code : 'UPSTREAM';
          if (index !== 0 || (!fallback && !(retry && status === 'UNREACHABLE')) || firstMs !== null || request.signal?.aborted ||
            !['UNREACHABLE','TIMEOUT','MODEL_NOT_FOUND','UPSTREAM','BAD_RESPONSE','PROVIDER_BILLING'].includes(status)) throw e;
          if (retry) await wait(200, undefined, { signal: request.signal }).catch(() => {});
        } finally {
          this.pending.delete(id);
          if (status === 'ok') this.failures.delete(id);
          else if (status !== 'CANCELLED') this.failures.set(id, Date.now() + 30000);
          await this.db.voiceInference.update({ where: { id: row.id }, data: {
            status, firstMs, latencyMs: Date.now()-start, inputTokens: reply?.promptTokens, outputTokens: reply?.completionTokens,
          } });
        }
      }
      throw new LlmError('DISABLED','No model configured.',503);
    } finally { this.active--; }
  }
}
