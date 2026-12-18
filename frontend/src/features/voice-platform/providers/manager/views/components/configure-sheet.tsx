import * as React from "react";
import {
  Button,
  FormField,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@wavenexa/ui";
import type { ApiError } from "@/services/api/client";
import { ProviderMark, type ProviderCatalogEntry, type UpdateProviderInput, type VoiceProviderConfig } from "@/features/voice-platform/shared";
import { OUTPUT_FORMATS, STT_MODELS } from "@/features/voice-platform/providers/manager/models/constants";
import { useProviderMutations } from "@/features/voice-platform/providers/manager/services/api";

interface Draft {
  baseUrl: string;
  region: string;
  model: string;
  streamingModel: string;
  sttModel: string;
  outputFormat: string;
  timeoutMs: string;
  costPer1kChars: string;
  costPerSttMinute: string;
}

const toDraft = (p: VoiceProviderConfig): Draft => ({
  baseUrl: p.baseUrl,
  region: p.region ?? "",
  model: p.model,
  streamingModel: p.streamingModel,
  sttModel: p.sttModel,
  outputFormat: p.outputFormat,
  timeoutMs: String(p.timeoutMs),
  costPer1kChars: String(p.costPer1kChars),
  costPerSttMinute: String(p.costPerSttMinute),
});

function SelectField({ id, label, value, onChange, options, description }: { id: string; label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; description?: string }) {
  return (
    <FormField label={label} htmlFor={id} description={description}>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}>
          <SelectValue placeholder="Choose…" />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FormField>
  );
}

/** Provider configuration: endpoint, models, output format, timeout and cost rates. */
export function ConfigureSheet({ provider, catalog, open, onOpenChange }: { provider: VoiceProviderConfig | null; catalog?: ProviderCatalogEntry; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { update } = useProviderMutations();
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const id = React.useId();

  React.useEffect(() => {
    if (open && provider) {
      setDraft(toDraft(provider));
      setErrors({});
    }
    // Reset only when opened or switched: background refetches must not wipe unsaved edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, provider?.id]);

  if (!provider || !draft) return null;
  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const models = (catalog?.models ?? []).map((m) => ({ value: m.id, label: `${m.name} — ${m.description}` }));
  const withCurrent = (opts: { value: string; label: string }[], current: string) => (current && !opts.some((o) => o.value === current) ? [{ value: current, label: current }, ...opts] : opts);
  const sttModels = withCurrent((STT_MODELS[provider.key] ?? []).map((m) => ({ value: m.id, label: m.name })), draft.sttModel);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body: UpdateProviderInput = {
      baseUrl: draft.baseUrl.trim(),
      region: draft.region.trim() || null,
      model: draft.model,
      streamingModel: draft.streamingModel,
      sttModel: draft.sttModel,
      outputFormat: draft.outputFormat,
      timeoutMs: Number(draft.timeoutMs),
      costPer1kChars: Number(draft.costPer1kChars),
      costPerSttMinute: Number(draft.costPerSttMinute),
    };
    update.mutate(
      { id: provider.id, body },
      {
        onSuccess: () => onOpenChange(false),
        onError: (err: ApiError) => {
          const details = (err.details ?? {}) as Record<string, string[]>;
          setErrors(Object.fromEntries(Object.entries(details).map(([k, v]) => [k, Array.isArray(v) ? v[0]! : String(v)])));
        },
      },
    );
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-lg">
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <SheetHeader className="border-b border-border">
            <div className="flex items-center gap-3 pr-8">
              <ProviderMark providerKey={provider.key} />
              <div className="min-w-0">
                <SheetTitle>Configure {provider.name}</SheetTitle>
                <SheetDescription>Endpoint, models and cost rates used for analytics.</SheetDescription>
              </div>
            </div>
          </SheetHeader>
          <div className="grid flex-1 content-start gap-5 overflow-y-auto p-5 scrollbar-thin">
            <fieldset className="grid gap-4">
              <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Endpoint</legend>
              <FormField label="Base URL" htmlFor={`${id}-url`} error={errors.baseUrl} description="Must be https. Leave empty for the provider default.">
                <Input id={`${id}-url`} value={draft.baseUrl} onChange={(e) => set({ baseUrl: e.target.value })} inputMode="url" spellCheck={false} />
              </FormField>
              <FormField label="Region" htmlFor={`${id}-region`} error={errors.region} description="Optional data residency region, e.g. eu or in.">
                <Input id={`${id}-region`} value={draft.region} onChange={(e) => set({ region: e.target.value })} placeholder="Default" />
              </FormField>
            </fieldset>
            <fieldset className="grid gap-4">
              <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Models</legend>
              <SelectField id={`${id}-model`} label="Synthesis model" value={draft.model} onChange={(v) => set({ model: v })} options={withCurrent(models, draft.model)} />
              <SelectField id={`${id}-stream`} label="Streaming model" description="Used for live calls; pick a low-latency model." value={draft.streamingModel} onChange={(v) => set({ streamingModel: v })} options={withCurrent(models, draft.streamingModel)} />
              <SelectField id={`${id}-stt`} label="Speech-to-text model" value={draft.sttModel} onChange={(v) => set({ sttModel: v })} options={sttModels} />
              <SelectField id={`${id}-format`} label="Output format" value={draft.outputFormat} onChange={(v) => set({ outputFormat: v })} options={withCurrent(OUTPUT_FORMATS, draft.outputFormat)} />
              {(errors.model || errors.streamingModel || errors.sttModel || errors.outputFormat) && (
                <p className="text-xs text-destructive">{errors.model ?? errors.streamingModel ?? errors.sttModel ?? errors.outputFormat}</p>
              )}
            </fieldset>
            <fieldset className="grid gap-4">
              <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Limits & cost</legend>
              <FormField label="Request timeout (ms)" htmlFor={`${id}-timeout`} error={errors.timeoutMs} description="1,000 – 120,000 ms">
                <Input id={`${id}-timeout`} type="number" min={1000} max={120000} step={500} value={draft.timeoutMs} onChange={(e) => set({ timeoutMs: e.target.value })} />
              </FormField>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Cost per 1k characters (USD)" htmlFor={`${id}-c1`} error={errors.costPer1kChars}>
                  <Input id={`${id}-c1`} type="number" min={0} step={0.001} value={draft.costPer1kChars} onChange={(e) => set({ costPer1kChars: e.target.value })} />
                </FormField>
                <FormField label="Cost per STT minute (USD)" htmlFor={`${id}-c2`} error={errors.costPerSttMinute}>
                  <Input id={`${id}-c2`} type="number" min={0} step={0.001} value={draft.costPerSttMinute} onChange={(e) => set({ costPerSttMinute: e.target.value })} />
                </FormField>
              </div>
            </fieldset>
          </div>
          <SheetFooter className="flex-row justify-end gap-2 border-t border-border">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={update.isPending}>
              Save configuration
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
