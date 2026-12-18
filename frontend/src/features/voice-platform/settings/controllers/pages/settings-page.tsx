import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Button,
  FormField,
  Input,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
} from "@wavenexa/ui";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Database, Lock, Trash2 } from "lucide-react";
import type { ApiError } from "@/services/api/client";
import { ComboBox, ErrorState, MultiSelect, PageSkeleton, SectionCard, TagInput, TimeAgo, useApiMutation, useCan, useConfirm } from "@/shared";
import { OUTPUT_FORMATS } from "@/features/voice-platform/providers/manager/models/constants";
import { useProviders } from "@/features/voice-platform/providers/manager/services/api";
import { PronunciationEditor } from "@/features/voice-platform/profiles/views/components/pronunciation-editor";
import { RangeField, VoicePage, VoicePicker, languageOptions, useVoiceApi, type VoicePlatformSettings } from "@/features/voice-platform/shared";

const LANGUAGE_OPTIONS = languageOptions();
const NONE = "__none";
const LATENCY_LABELS = ["Off (best quality)", "Light", "Balanced", "Strong", "Max (lowest latency)"];

/** Comparable form of the editable settings (server-measured fields excluded). */
const editable = (s: VoicePlatformSettings) => {
  const { updatedAt: _u, cache, ...rest } = s;
  return JSON.stringify({ ...rest, cache: { ...cache, usedMb: 0 } });
};

function SwitchRow({ label, description, checked, onChange }: { label: string; description?: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = React.useId();
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-border px-3.5 py-3">
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <span className="block text-sm font-medium">{label}</span>
        {description && <span className="block text-xs text-muted-foreground">{description}</span>}
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

function NumberField({ label, value, onChange, min, max, step = 1, error, description, suffix }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; error?: string; description?: string; suffix?: string }) {
  const id = React.useId();
  return (
    <FormField label={label} htmlFor={id} error={error} description={description ?? `${min.toLocaleString()} – ${max.toLocaleString()}${suffix ? ` ${suffix}` : ""}`}>
      <Input id={id} type="number" inputMode="numeric" min={min} max={max} step={step} value={Number.isFinite(value) ? value : ""} onChange={(e) => onChange(e.target.value === "" ? NaN : Number(e.target.value))} />
    </FormField>
  );
}

function SelectField({ label, value, onChange, options, error }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; error?: string }) {
  const id = React.useId();
  return (
    <FormField label={label} htmlFor={id} error={error}>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}>
          <SelectValue />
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

/** Voice Settings: platform-wide defaults, fallback, recording, streaming, cache, dictionary and policies. */
export function VoiceSettingsPage() {
  const { api, key } = useVoiceApi();
  const canManage = useCan("voice:manage");
  const confirm = useConfirm();
  const reduce = useReducedMotion();
  const { data, isLoading, error, refetch } = useQuery({ queryKey: key("settings"), queryFn: () => api.get<VoicePlatformSettings>("/settings") });
  const providers = useProviders().data?.items ?? [];
  const [draft, setDraft] = React.useState<VoicePlatformSettings | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  const dirty = !!draft && !!data && editable(draft) !== editable(data);
  // Follow the server while there are no local edits.
  React.useEffect(() => {
    if (data && (!draft || !dirty)) setDraft(structuredClone(data));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const save = useApiMutation<VoicePlatformSettings, VoicePlatformSettings>({
    mutationFn: (body) => api.put("/settings", body),
    invalidate: [key("settings"), key("providers")],
    success: "Voice settings saved",
    onSuccess: (s) => {
      setDraft(structuredClone(s));
      setErrors({});
    },
    onError: (e: ApiError) => {
      const details = (e.details ?? {}) as Record<string, unknown>;
      setErrors(Object.fromEntries(Object.entries(details).map(([k, v]) => [k, Array.isArray(v) ? String(v[0]) : String(v)])));
      return false;
    },
  });
  const clearCache = useApiMutation<void, VoicePlatformSettings>({
    mutationFn: () => api.post("/settings/cache/clear"),
    invalidate: [key("settings")],
    success: "Voice cache cleared",
  });

  if (isLoading || (!draft && !error))
    return (
      <VoicePage title="Voice Settings" icon="Settings">
        <PageSkeleton cards={4} />
      </VoicePage>
    );
  if (error || !draft || !data)
    return (
      <VoicePage title="Voice Settings" icon="Settings">
        <ErrorState error={error} onRetry={() => refetch()} />
      </VoicePage>
    );

  const d = draft;
  const set = (patch: Partial<VoicePlatformSettings>) => setDraft((x) => (x ? { ...x, ...patch } : x));
  const setIn = <K extends "recording" | "streaming" | "cache" | "policies">(k: K, patch: Partial<VoicePlatformSettings[K]>) => setDraft((x) => (x ? { ...x, [k]: { ...x[k], ...patch } } : x));
  const providerOptions = providers.map((p) => ({ value: p.id, label: `${p.name}${p.enabled ? "" : " (disabled)"}${p.mode === "demo" ? " · demo" : ""}` }));
  const cachePct = data.cache.maxSizeMb ? (data.cache.usedMb / data.cache.maxSizeMb) * 100 : 0;

  return (
    <VoicePage title="Voice Settings" icon="Settings" description="Platform-wide voice defaults and policies for every agent in your organization.">
      {!canManage && (
        <Alert variant="neutral" icon={<Lock />} title="Read-only">
          You need the Manage voice platform permission to change these settings.
        </Alert>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (dirty) save.mutate(d);
        }}
        className="grid gap-6"
      >
        <fieldset disabled={!canManage} className="grid min-w-0 gap-6 lg:grid-cols-2">
          <SectionCard title="Defaults" description="Used when an agent or profile doesn't choose.">
            <div className="grid gap-4">
              <SelectField label="Default provider" value={d.defaultProviderId ?? ""} onChange={(v) => set({ defaultProviderId: v })} options={providerOptions} error={errors.defaultProviderId} />
              <FormField label="Default language" htmlFor="vs-lang" error={errors.defaultLanguage}>
                <ComboBox id="vs-lang" value={d.defaultLanguage} onChange={(v) => v && set({ defaultLanguage: v })} options={LANGUAGE_OPTIONS} allowClear={false} disabled={!canManage} searchPlaceholder="Search languages…" />
              </FormField>
            </div>
          </SectionCard>

          <SectionCard title="Fallback" description="Takes over when the primary provider or voice fails.">
            <div className="grid gap-4">
              <SelectField
                label="Fallback provider"
                value={d.fallbackProviderId ?? NONE}
                onChange={(v) => set({ fallbackProviderId: v === NONE ? null : v })}
                options={[{ value: NONE, label: "None" }, ...providerOptions]}
                error={errors.fallbackProviderId}
              />
              <FormField label="Fallback voice" htmlFor="vs-fallback-voice" error={errors.fallbackVoiceId} description="Spoken when an agent's voice is unavailable.">
                <VoicePicker id="vs-fallback-voice" value={d.fallbackVoiceId} onChange={(v) => set({ fallbackVoiceId: v })} disabled={!canManage} />
              </FormField>
            </div>
          </SectionCard>

          <SectionCard title="Recording" description="Call recording and retention.">
            <div className="grid gap-3">
              <SwitchRow label="Record calls" checked={d.recording.enabled} onChange={(v) => setIn("recording", { enabled: v })} />
              <SwitchRow label="Announce recording" description="Tell callers the call is recorded." checked={d.recording.announce} onChange={(v) => setIn("recording", { announce: v })} />
              <SwitchRow label="Redact personal data" description="Mask card numbers, phone numbers and emails in transcripts." checked={d.recording.redactPii} onChange={(v) => setIn("recording", { redactPii: v })} />
              <div className="grid gap-4 sm:grid-cols-2">
                <NumberField label="Retention (days)" value={d.recording.retentionDays} min={1} max={3650} onChange={(v) => setIn("recording", { retentionDays: v })} error={errors["recording.retentionDays"]} />
                <SelectField label="Format" value={d.recording.format} onChange={(v) => setIn("recording", { format: v as "mp3" | "wav" })} options={[{ value: "mp3", label: "MP3 (smaller)" }, { value: "wav", label: "WAV (lossless)" }]} />
              </div>
            </div>
          </SectionCard>

          <SectionCard title="Streaming" description="Real-time audio for live calls.">
            <div className="grid gap-4">
              <SwitchRow label="Stream audio" description="Start speaking before the whole reply is synthesized." checked={d.streaming.enabled} onChange={(v) => setIn("streaming", { enabled: v })} />
              <RangeField
                label="Latency optimization"
                min={0}
                max={4}
                step={1}
                value={d.streaming.latencyOptimization}
                onChange={(v) => setIn("streaming", { latencyOptimization: v })}
                format={(v) => LATENCY_LABELS[v] ?? String(v)}
                hint={errors["streaming.latencyOptimization"] ?? "Higher values cut latency at some cost to quality."}
                disabled={!canManage}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField label="Output format" value={d.streaming.outputFormat} onChange={(v) => setIn("streaming", { outputFormat: v })} options={OUTPUT_FORMATS} error={errors["streaming.outputFormat"]} />
                <NumberField label="Chunk size (ms)" value={d.streaming.chunkMs} min={50} max={2000} step={50} onChange={(v) => setIn("streaming", { chunkMs: v })} error={errors["streaming.chunkMs"]} />
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="Voice cache"
            description="Re-uses audio for repeated phrases (greetings, menus) to save cost and latency."
            action={
              canManage && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  leftIcon={<Trash2 />}
                  disabled={!data.cache.usedMb}
                  loading={clearCache.isPending}
                  onClick={() =>
                    confirm({
                      title: "Clear the voice cache?",
                      description: `${data.cache.usedMb} MB of cached audio will be removed. Phrases are synthesized again the next time they're spoken.`,
                      confirmLabel: "Clear cache",
                      destructive: true,
                      onConfirm: () => clearCache.mutateAsync(),
                    })
                  }
                >
                  Clear cache
                </Button>
              )
            }
          >
            <div className="grid gap-4">
              <div className="grid gap-2 rounded-xl border border-border bg-muted/30 p-3.5">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2 font-medium">
                    <Database className="size-4 text-primary" aria-hidden /> {data.cache.usedMb.toLocaleString()} MB used
                  </span>
                  <span className="text-muted-foreground tabular-nums">of {data.cache.maxSizeMb.toLocaleString()} MB</span>
                </div>
                <Progress value={cachePct} aria-label="Voice cache usage" indicatorClassName={cachePct > 85 ? "bg-warning" : undefined} />
              </div>
              <SwitchRow label="Cache synthesized audio" checked={d.cache.enabled} onChange={(v) => setIn("cache", { enabled: v })} />
              <div className="grid gap-4 sm:grid-cols-2">
                <NumberField label="Time to live (hours)" value={d.cache.ttlHours} min={1} max={720} onChange={(v) => setIn("cache", { ttlHours: v })} error={errors["cache.ttlHours"]} />
                <NumberField label="Max size (MB)" value={d.cache.maxSizeMb} min={16} max={10240} step={16} onChange={(v) => setIn("cache", { maxSizeMb: v })} error={errors["cache.maxSizeMb"]} />
              </div>
            </div>
          </SectionCard>

          <SectionCard title="Global voice policies" description="Apply to every agent and call.">
            <div className="grid gap-3">
              <SwitchRow label="Require consent for voice cloning" description="The speaker must confirm before a clone is created." checked={d.policies.requireCloneConsent} onChange={(v) => setIn("policies", { requireCloneConsent: v })} />
              <SwitchRow label="AI disclosure" description="Tell callers they're speaking with an AI." checked={d.policies.aiDisclosure} onChange={(v) => setIn("policies", { aiDisclosure: v })} />
              {d.policies.aiDisclosure && (
                <FormField label="Disclosure message" htmlFor="vs-disclosure" error={errors["policies.disclosureMessage"]}>
                  <Textarea id="vs-disclosure" rows={2} maxLength={300} value={d.policies.disclosureMessage} onChange={(e) => setIn("policies", { disclosureMessage: e.target.value })} />
                </FormField>
              )}
              <SwitchRow label="Profanity filter" description="Mask profanity in agent speech and transcripts." checked={d.policies.profanityFilter} onChange={(v) => setIn("policies", { profanityFilter: v })} />
              <FormField label="Blocked words" htmlFor="vs-blocked" error={errors["policies.blockedWords"]} description="Agents never say these. Press Enter or comma to add.">
                <TagInput id="vs-blocked" value={d.policies.blockedWords} onChange={(v) => setIn("policies", { blockedWords: v })} placeholder="e.g. guarantee" max={200} validate={(w) => (w.length > 40 ? "Up to 40 characters" : null)} />
              </FormField>
              <div className="grid gap-4 sm:grid-cols-2">
                <NumberField label="Max call length (minutes)" value={d.policies.maxCallMinutes} min={1} max={240} onChange={(v) => setIn("policies", { maxCallMinutes: v })} error={errors["policies.maxCallMinutes"]} />
                <FormField label="Allowed languages" htmlFor="vs-langs" error={errors["policies.allowedLanguages"]} description="Empty = all languages.">
                  <MultiSelect id="vs-langs" value={d.policies.allowedLanguages} onChange={(v) => setIn("policies", { allowedLanguages: v })} options={LANGUAGE_OPTIONS} placeholder="All languages" searchPlaceholder="Search languages…" disabled={!canManage} />
                </FormField>
              </div>
            </div>
          </SectionCard>

          <SectionCard className="lg:col-span-2" title="Pronunciation dictionary" description="Organization-wide rules applied to every voice, after each profile's own rules.">
            <PronunciationEditor value={d.pronunciation} onChange={(r) => set({ pronunciation: r })} disabled={!canManage} errors={errors} max={200} />
          </SectionCard>
        </fieldset>

        <p className="text-xs text-muted-foreground">
          Last updated <TimeAgo value={data.updatedAt} />
        </p>

        <AnimatePresence>
          {dirty && canManage && (
            <motion.div
              initial={reduce ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: 16 }}
              transition={{ duration: 0.2 }}
              className="sticky bottom-4 z-20 flex flex-col gap-3 rounded-2xl border border-border bg-card/95 p-3 shadow-xl backdrop-blur sm:flex-row sm:items-center sm:justify-between sm:px-4"
              role="region"
              aria-label="Unsaved changes"
            >
              <p className="text-sm font-medium">You have unsaved changes</p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1 sm:flex-none"
                  onClick={() => {
                    setDraft(structuredClone(data));
                    setErrors({});
                  }}
                >
                  Discard
                </Button>
                <Button type="submit" className="flex-1 sm:flex-none" loading={save.isPending}>
                  Save changes
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </form>
    </VoicePage>
  );
}
