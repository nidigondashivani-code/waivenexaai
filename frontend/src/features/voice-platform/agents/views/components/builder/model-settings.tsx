import { useQuery } from "@tanstack/react-query";
import { Button } from "@wavenexa/ui";
import type { VoiceAgent } from "@/features/voice-platform/shared";
import { useVoiceApi } from "@/features/voice-platform/shared/services/api";

type Config = NonNullable<VoiceAgent["personality"]["modelConfig"]>;
interface Choice {
  id: string;
  name: string;
  status: string;
  maxContext: number;
  maxTokens: number;
  count: number;
  latency: number | null;
  errors: number;
  dailyLimit: number | null;
}
const control = "mt-1 block h-10 w-full rounded-lg border border-border bg-background px-3 text-sm";
export function ModelSettings({ value, change }: { value?: Config; change: (config: Config) => void }) {
  const { api, key } = useVoiceApi();
  const models = useQuery({
    queryKey: key("agents", "models"),
    queryFn: ({ signal }) => api.get<Choice[]>("/agents/models", undefined, signal),
    staleTime: 15000, retry: false,
  });
  const choices = models.data ?? [];
  const selected = choices.find(x => x.id === value?.model);
  const patch = (fields: Partial<Config>) => {
    const next = { temperature: 0.4, context: 4096, maxTokens: 160, fallback: null, model: "", ...value, ...fields };
    if (next.model === next.fallback) next.fallback = null;
    change(next);
  };
  return (
    <section className="grid gap-3 rounded-xl border border-border p-4 text-sm" aria-label="AI model configuration">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">AI model configuration</h3>
        <Button type="button" size="sm" variant="outline" loading={models.isFetching} onClick={() => void models.refetch()}>Test model connection</Button>
      </div>
      <p className="text-xs text-muted-foreground" role="status">
        Ollama &middot; {models.isError ? "Model check failed. You can still save this draft." : models.isFetching ? "Checking server..." :
          selected ? selected.status + " / " + selected.count + " requests today / " + selected.errors + " errors" +
            (selected.latency == null ? "" : " / " + selected.latency + " ms average") :
          value ? "Model unavailable for this organization" : "Using the server default"}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>AI model
          <select className={control} value={value?.model ?? ""} onChange={e => patch({ model: e.target.value })}>
            {!selected && <option disabled value={value?.model ?? ""}>{value?.model ?? "Server default"}</option>}
            {choices.map(m => <option key={m.id} value={m.id}>{m.name} ({m.status})</option>)}
          </select>
        </label>
        <label>Fallback model
          <select disabled={!value} className={control} value={value?.fallback ?? ""} onChange={e => patch({ fallback: e.target.value || null })}>
            <option value="">None</option>
            {choices.filter(m => m.id !== value?.model).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </label>
      </div>
      {value && <div className="grid gap-3 sm:grid-cols-3">
        <label>Temperature ({value.temperature})
          <input className="mt-3 block w-full accent-primary" type="range" min={0} max={1} step={0.05} value={value.temperature} onChange={e => patch({ temperature: +e.target.value })} />
        </label>
        <label>Response tokens
          <select className={control} value={value.maxTokens} onChange={e => patch({ maxTokens: +e.target.value })}>
            {[...new Set([64,128,160,256,400,value.maxTokens])].filter(n => n === value.maxTokens || n <= (selected?.maxTokens ?? 400)).map(n => <option key={n}>{n}</option>)}
          </select>
        </label>
        <label>Context length
          <select className={control} value={value.context} onChange={e => patch({ context: +e.target.value })}>
            {[...new Set([1024,2048,4096,8192,value.context])].filter(n => n === value.context || n <= (selected?.maxContext ?? 8192)).map(n => <option key={n}>{n}</option>)}
          </select>
        </label>
      </div>}
      <p className="text-xs text-muted-foreground">Llama for general conversations, Qwen for multilingual knowledge and DeepSeek for reasoning. Connection checks verify installation only. Configure language, knowledge and memory in steps 4 to 6.</p>
    </section>
  );
}
