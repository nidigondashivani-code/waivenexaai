import assert from "node:assert/strict";

export async function checkModels({ prisma, services, org, owner, agent, request, base, session }) {
  const registry = services.llmService.models;
  const models = await request("/agents/models");
  const dev = process.argv.includes("--dev-models");
  const count = dev ? 6 : 3;
  assert.equal(models.length, count);
  const detail = await request("/agents/" + agent.id);
  assert.equal(detail.personality.modelConfig.model, dev ? "llama3.2:3b" : "llama3.1:8b");
  const config = { ...detail.personality.modelConfig, model: dev ? "qwen2.5:3b" : "qwen2.5:14b", fallback: dev ? "deepseek-r1:1.5b" : "deepseek-r1:7b" };
  const patch = modelConfig => fetch(base + "/agents/" + agent.id, {
    method: "PATCH", headers: { Authorization: "Bearer " + session.body.accessToken, "Content-Type": "application/json" },
    body: JSON.stringify({ personality: { ...detail.personality, modelConfig } }),
  });
  assert.equal((await patch({ ...config, context: 100000 })).status, 400);
  assert.equal((await patch({ ...config, fallback: config.model })).status, 400);
  assert.equal((await patch(config)).status, 200);
  assert.deepEqual((await request("/agents/" + agent.id)).personality.modelConfig, config);
  const rule = { id: config.model, organizationId: org.id, enabled: false, dailyLimit: 1 };
  await registry.change(rule, owner.id);
  assert.equal((await patch(config)).status, 403);
  assert.equal((await request("/agents/models")).length, count - 1);
  const other = await prisma.organization.findFirstOrThrow({ where: { id: { not: org.id } } });
  assert.equal((await registry.list(other.id)).length, count);
  await registry.change({ ...rule, enabled: true }, owner.id);
  const scope = { config, organizationId: org.id, agentId: agent.id };
  const { OllamaProvider } = await import("../backend/dist/services/ai/llm/ollama.provider.js");
  const attempts = [];
  // Reserved port 1 deliberately refuses requests. Never invoke an installed model here.
  const run = () => registry.run({ messages: [], voice: scope }, scope, model => {
    attempts.push(model);
    return new OllamaProvider({ model, baseUrl: "http://127.0.0.1:1", timeoutMs: 500 });
  }, true).next();
  const first = assert.rejects(run(), e => e.code === "UNREACHABLE");
  if ((Number(process.env.VOICE_LLM_CONCURRENCY) || 1) === 1) {
    await assert.rejects(run(), e => e.status === 429);
  }
  await first;
  assert.deepEqual(attempts, [config.model, config.fallback]);
  await assert.rejects(run(), e => e.status === 429);
  assert.equal(await prisma.voiceInference.count({ where: { organizationId: org.id, fallback: true } }), 1);
  assert.equal(await prisma.voicePolicyAudit.count(), 2);
  const health = await request("/agents/models");
  assert.equal(health.find(m => m.id === config.fallback).fallbacks, 1);
  assert.equal(health.find(m => m.id === config.model).errors, 1);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(registry.run({ messages: [], signal: controller.signal }, scope, () => { throw Error("Unexpected inference"); }, true).next(), e => e.code === "CANCELLED");
  console.log("Model checks passed", models.map(m => m.id + "=" + m.status).join(", "));
}
