// Runs sequentially against an already provisioned local Ollama server. Never pulls weights.
import { modelId, lightweight } from '../backend/dist/services/ai/llm/voice-models.js';
import { OllamaProvider } from '../backend/dist/services/ai/llm/ollama.provider.js';
const baseUrl = 'http://127.0.0.1:11434';
for (const model of process.argv.includes("--production-models") ? modelId.options.filter(m => !lightweight.includes(m)) : lightweight) {
  const provider = new OllamaProvider({ baseUrl, model, timeoutMs: 120000, keepAlive: '2m' });
  const { status } = await provider.status();
  console.log(model, status);
  if (status !== 'ready') { process.exitCode = 1; continue; }
  if (!process.argv.includes('--generate')) continue;
  try {
    for (const language of ['English','Hindi','Marathi']) {
      const started = performance.now();
      let first;
      let text = '';
      for await (const delta of provider.chatStream({ messages: [{ role: 'user', content: 'In ' + language +
        ', ask a customer when they would like a callback. One sentence.' }], maxTokens: 160, temperature: 0.1 })) {
        first ??= Math.round(performance.now()-started);
        text += delta;
      }
      console.log({ language, firstMs: first, totalMs: Math.round(performance.now()-started), text });
    }
  } finally {
    await fetch(baseUrl + '/api/generate', { method: 'POST', body: JSON.stringify({ model, keep_alive: 0 }),
      headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000) });
  }
}
