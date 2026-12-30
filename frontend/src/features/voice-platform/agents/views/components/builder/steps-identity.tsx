import * as React from "react";
import { Badge, Button, EmptyState, FormField, Label, Skeleton, Spinner, Textarea, cn } from "@wavenexa/ui";
import { Check, Languages, Mic, Plus, Wand2 } from "lucide-react";
import { ComboBox, MultiSelect, TagInput } from "@/shared/views/components/pickers";
import {
  ChoiceGroup,
  PERSONALITIES,
  PreviewButton,
  SpeechTester,
  VoiceAvatar,
  languageName,
  languageOptions,
  useProfileOptions,
  type AgentPersonality,
} from "@/features/voice-platform/shared";
import { useCan } from "@/shared/services/hooks/use-organization";
import { MountOnOpen } from "@/shared/views/components/lazy";
import { useClone } from "@/features/voice-platform/cloning/services/api";
import { dynamic } from "@/shared/controllers/router";

import { DisabledBadge } from "@/features/voice-platform/sectors/views/components/enabled-control";
import { FieldError, FieldGroup, SwitchRow, type StepProps } from "./fields";

const CreateCloneDialog = dynamic(() => import("@/features/voice-platform/cloning/views/components/create-clone-dialog").then(m => m.CreateCloneDialog), { loading: () => <Spinner /> });
const ProfileEditor = dynamic(() => import("@/features/voice-platform/profiles/views/components/profile-editor").then(m => m.ProfileEditor), { loading: () => <Spinner /> });

/* Steps 2–4 of the agent builder (step 1 is in ./step-basics). Code-split: loaded with dynamic() (src/shared/controllers/router). */

/* ------------------------------------------------------------ 2 Voice profile */

/** Choose a library voice or clone one without leaving the builder; either way it becomes the agent's voice. */
function AddVoice({ sector, onReady }: { sector: StepProps["sector"]; onReady: (profileId: string) => void }) {
  const canCreate = useCan("voice:create");
  const canClone = useCan("voice:clone");
  const [cloning, setCloning] = React.useState(false);
  const [cloneId, setCloneId] = React.useState<string | null>(null);
  const [editor, setEditor] = React.useState<{ open: boolean; voiceId: string | null }>({ open: false, voiceId: null });
  const { data: clone } = useClone(cloneId);

  // A finished clone opens as a voice profile, ready to tune and use.
  React.useEffect(() => {
    if (clone?.id !== cloneId || clone?.status !== "READY" || !clone.voiceId) return;
    setCloneId(null);
    setEditor({ open: true, voiceId: clone.voiceId });
  }, [clone, cloneId]);

  if (!canCreate) return null;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" leftIcon={<Plus />} onClick={() => setEditor({ open: true, voiceId: null })}>
          Choose a library voice
        </Button>
        {canClone && (
          <Button type="button" variant="outline" size="sm" leftIcon={<Mic />} onClick={() => setCloning(true)} disabled={clone?.status === "PROCESSING"}>
            Clone a voice
          </Button>
        )}
      </div>
      {clone?.status === "PROCESSING" && (
        <div role="status" className="flex items-center gap-3 rounded-xl border border-border bg-muted/30 px-3 py-2.5 text-sm">
          <Spinner className="size-4" /> Cloning {clone.name}: {clone.stage} ({clone.progress}%)
        </div>
      )}
      {clone?.status === "FAILED" && (
        <p role="alert" className="text-sm text-destructive">
          {clone.name} could not be cloned: {clone.error ?? "the provider rejected the recording."}
        </p>
      )}
      <MountOnOpen open={cloning}>
        <CreateCloneDialog open={cloning} onOpenChange={setCloning} departmentId={sector?.id} onCreated={(c) => setCloneId(c.id)} />
      </MountOnOpen>
      <MountOnOpen open={editor.open}>
        <ProfileEditor
          open={editor.open}
          profile={null}
          initialVoiceId={editor.voiceId}
          departmentId={sector?.id}
          onOpenChange={(open) => setEditor((e) => ({ ...e, open }))}
          onCreated={(p) => onReady(p.id)}
        />
      </MountOnOpen>
    </div>
  );
}

export function VoiceStep({ form, set, errors, sector }: StepProps) {
  const { data, isLoading, isError, refetch } = useProfileOptions();
  const sample = form.personality.greeting || `Hi, this is ${form.name || "your assistant"}. How can I help you today?`;
  if (isError && !data) return <button type="button" onClick={() => void refetch()}>Could not load voice profiles. Retry</button>;
  if (isLoading) {
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-36 rounded-2xl" />
        ))}
      </div>
    );
  }
  if (!data?.length) {
    return (
      <EmptyState
        icon={<Mic />}
        title="No voice profiles yet"
        description="Choose a voice from the library or clone one. You can tune its speed, stability and pronunciation."
        action={<AddVoice sector={sector} onReady={(voiceProfileId) => set({ voiceProfileId })} />}
      />
    );
  }
  return (
    <div className="grid gap-4">
      <AddVoice sector={sector} onReady={(voiceProfileId) => set({ voiceProfileId })} />
      <div role="radiogroup" aria-label="Voice profile" aria-describedby={errors.voiceProfileId ? "voice-error" : undefined} className="grid gap-3 sm:grid-cols-2">
        {data.map((p) => {
          const on = form.voiceProfileId === p.id;
          return (
            <div
              key={p.id}
              role="radio"
              aria-checked={on}
              tabIndex={0}
              onClick={() => set({ voiceProfileId: p.id })}
              onKeyDown={(e) => {
                if (e.key === " " || e.key === "Enter") {
                  e.preventDefault();
                  set({ voiceProfileId: p.id });
                }
              }}
              className={cn(
                "group relative flex cursor-pointer flex-col gap-3 rounded-2xl border bg-card p-4 transition-all duration-200 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30",
                on ? "border-primary bg-primary/5 shadow-sm ring-1 ring-primary/30" : "border-border hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md",
              )}
            >
              <div className="flex items-start gap-3">
                <VoiceAvatar name={p.voice?.name ?? p.name} gender={p.voice?.gender ?? "neutral"} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                    <span className="truncate">{p.name}</span>
                    {p.isDefault && (
                      <Badge variant="soft" size="sm">
                        Default
                      </Badge>
                    )}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {p.voice?.name ?? "Voice unavailable"} · {languageName(p.language)}
                    {p.accent ? ` · ${p.accent}` : ""}
                  </p>
                  <DisabledBadge enabled={p.enabled} />
                </div>
                <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border", on ? "border-primary bg-primary text-primary-foreground" : "border-border")} aria-hidden>
                  {on && <Check className="size-3" />}
                </span>
              </div>
              <dl className="grid grid-cols-3 gap-1.5 text-center">
                {[
                  ["Speed", `${p.settings.speed.toFixed(2)}×`],
                  ["Stability", `${Math.round(p.settings.stability * 100)}%`],
                  ["Emotion", p.settings.emotion],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-muted/50 px-1.5 py-1">
                    <dt className="text-2xs text-muted-foreground">{k}</dt>
                    <dd className="truncate text-xs font-semibold capitalize">{v}</dd>
                  </div>
                ))}
              </dl>
              <PreviewButton id={`builder-profile-${p.id}`} request={{ profileId: p.id, text: sample }} label="Preview" className="w-fit" />
            </div>
          );
        })}
      </div>
      <FieldError id="voice-error">{errors.voiceProfileId}</FieldError>
    </div>
  );
}

/* -------------------------------------------------------------- 3 Personality */

import { ModelSettings } from "./model-settings";

export function PersonalityStep({ form, set, errors }: StepProps) {
  const p = form.personality;
  const setP = (patch: Partial<typeof p>) => set({ personality: { ...p, ...patch } });
  const changePreset = (preset: AgentPersonality) => {
    const prev = PERSONALITIES.find((x) => x.value === p.preset);
    const next = PERSONALITIES.find((x) => x.value === preset)!;
    const keepTraits = p.traits.length && JSON.stringify(p.traits) !== JSON.stringify(prev?.traits ?? []);
    setP({ preset, traits: keepTraits ? p.traits : [...next.traits] });
  };
  const custom = p.preset === "custom";
  return (
    <div className="grid gap-6">
      <ModelSettings value={p.modelConfig} change={modelConfig => setP({ modelConfig })} />
      <FieldGroup title="Personality" description="Sets tone, pacing and how the agent handles objections.">
        <ChoiceGroup label="Personality" options={PERSONALITIES.map((x) => ({ value: x.value, label: x.label, description: x.description }))} value={p.preset} onChange={changePreset} columns={3} />
      </FieldGroup>

      <FormField label="Traits" description="Adjectives the agent embodies. Press Enter to add.">
        <TagInput id="agent-traits" value={p.traits} onChange={(traits) => setP({ traits })} placeholder="e.g. empathetic" max={12} validate={(t) => (t.length > 30 ? "Keep traits short" : null)} />
      </FormField>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <FormField
          label="Greeting"
          required
          error={errors.greeting}
          description="The first sentence callers hear."
          labelAction={form.voiceProfileId && p.greeting.trim() ? <PreviewButton id="builder-greeting" request={{ profileId: form.voiceProfileId, text: p.greeting }} label="Hear it" size="xs" variant="ghost" /> : undefined}
        >
          <Textarea id="agent-greeting" value={p.greeting} onChange={(e) => setP({ greeting: e.target.value })} rows={4} maxLength={500} placeholder={`Hi, thanks for calling! This is ${form.name || "Maya"}. How can I help?`} />
        </FormField>
        <div className="grid content-start gap-2">
          <Label className="flex items-center gap-1.5">
            <Wand2 className="size-3.5 text-primary" aria-hidden /> Try a phrase
          </Label>
          {form.voiceProfileId ? (
            <SpeechTester key={form.voiceProfileId} id="builder-speech-tester" request={{ profileId: form.voiceProfileId }} defaultText="Let me check that for you — one moment please." rows={3} />
          ) : (
            <p className="rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground">Choose a voice profile in step 2 to hear phrases in the agent's voice.</p>
          )}
        </div>
      </div>

      <FormField
        label={custom ? "Custom instructions" : "System prompt / additional instructions"}
        required={custom}
        error={errors.instructions}
        description={custom ? "Describe exactly how the agent should behave." : "Optional rules appended to the personality (escalations, things never to say…)."}
      >
        <Textarea
          id="agent-instructions"
          value={p.instructions}
          onChange={(e) => setP({ instructions: e.target.value })}
          rows={5}
          maxLength={4000}
          placeholder="Always confirm the caller's name. Never quote discounts above 10% without approval."
        />
      </FormField>
    </div>
  );
}

/* ----------------------------------------------------------------- 4 Language */

export function LanguageStep({ form, set, errors }: StepProps) {
  const l = form.languages;
  const setL = (patch: Partial<typeof l>) => set({ languages: { ...l, ...patch } });
  const options = React.useMemo(() => languageOptions(), []);
  const secondaryOptions = React.useMemo(() => options.filter((o) => o.value !== l.primary), [options, l.primary]);
  return (
    <div className="grid gap-6">
      <div className="grid gap-5 md:grid-cols-2">
        <FormField label="Primary language" required error={errors.primary} description="Used for the greeting and by default.">
          <ComboBox
            id="agent-primary-language"
            value={l.primary}
            onChange={(v) => setL({ primary: v ?? "", secondary: l.secondary.filter((x) => x !== v) })}
            options={options}
            allowClear={false}
            placeholder="Choose a language"
            searchPlaceholder="Search languages…"
          />
        </FormField>
        <FormField label="Secondary languages" description="The agent switches when a caller prefers one of these.">
          <MultiSelect id="agent-secondary-languages" value={l.secondary} onChange={(secondary) => setL({ secondary })} options={secondaryOptions} placeholder="Add languages" searchPlaceholder="Search languages…" max={10} />
        </FormField>
      </div>
      {l.secondary.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Languages">
          {[l.primary, ...l.secondary].map((code, i) => (
            <li key={code}>
              <Badge variant={i === 0 ? "default" : "outline"} size="md">
                {languageName(code)}
                {i === 0 && " · primary"}
              </Badge>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        <SwitchRow icon={<Languages />} title="Auto-detect language" description="Detect the caller's language from their first sentence and reply in it." checked={l.autoDetect} onChange={(autoDetect) => setL({ autoDetect })} />
        <SwitchRow
          icon={<Wand2 />}
          title="Real-time translation"
          description="Translate between the caller and your team during warm transfers and in transcripts."
          checked={l.translation}
          onChange={(translation) => setL({ translation })}
        />
      </div>
    </div>
  );
}
