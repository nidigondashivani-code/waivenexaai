import { branding } from "@/config/branding";
import * as React from "react";
import {
  Button,
  Card,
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
  Switch,
  Textarea,
} from "@wavenexa/ui";
import { RotateCcw, Sparkles } from "lucide-react";
import type { ApiError } from "@/services/api/client";
import { ComboBox } from "@/shared";
import {
  DEFAULT_VOICE_SETTINGS,
  RangeField,
  SpeechTester,
  VOICE_ACCENTS,
  VOICE_EMOTIONS,
  VOICE_LANGUAGES,
  VoiceAvatar,
  VoicePicker,
  languageName,
  languageOptions,
  useVoiceOptions,
  type PronunciationRule,
  type VoiceProfile,
  type VoiceProfileInput,
  type VoiceSettings,
} from "@/features/voice-platform/shared";
import { useProfileMutations } from "@/features/voice-platform/profiles/services/api";
import { PronunciationEditor } from "./pronunciation-editor";

interface Draft {
  name: string;
  description: string;
  voiceId: string | null;
  language: string;
  accent: string;
  settings: VoiceSettings;
  pronunciation: PronunciationRule[];
}

const fromProfile = (p: VoiceProfile): Draft => ({
  name: p.name,
  description: p.description,
  voiceId: p.voiceId,
  language: p.language,
  accent: p.accent,
  settings: { ...DEFAULT_VOICE_SETTINGS, ...p.settings },
  pronunciation: p.pronunciation.map((r) => ({ ...r })),
});

const blank = (): Draft => ({ name: "", description: "", voiceId: null, language: "en-US", accent: "", settings: { ...DEFAULT_VOICE_SETTINGS }, pronunciation: [] });

const capitalize = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
const LANGUAGE_OPTIONS = languageOptions();

/**
 * Create / edit a voice profile. Left: identity, voice and tuning; right: a live preview that speaks
 * the unsaved settings. `profile` null = create (optionally prefilled with `initialVoiceId`).
 */
export function ProfileEditor({
  open,
  onOpenChange,
  profile,
  initialVoiceId,
  departmentId,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  profile: VoiceProfile | null;
  initialVoiceId?: string | null;
  /** The sector a new profile belongs to (defaults to the caller's own). */
  departmentId?: string | null;
  onCreated?: (profile: VoiceProfile) => void;
}) {
  const [draft, setDraft] = React.useState<Draft>(blank);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const voices = useVoiceOptions().data;
  const id = React.useId();
  const onFieldErrors = (e: ApiError) => {
    const details = (e.details ?? {}) as Record<string, unknown>;
    const mapped = Object.fromEntries(Object.entries(details).map(([k, v]) => [k, Array.isArray(v) ? String(v[0]) : String(v)]));
    if (e.code === "PROFILE_EXISTS") mapped.name = e.message;
    setErrors(mapped);
    return Object.keys(mapped).length > 0;
  };
  const { create, update } = useProfileMutations({ onFieldErrors });
  const saving = create.isPending || update.isPending;
  const prefilled = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setErrors({});
    prefilled.current = null;
    if (profile) setDraft(fromProfile(profile));
    else setDraft({ ...blank(), voiceId: initialVoiceId ?? null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, profile?.id, initialVoiceId]);

  // Prefill language and accent from the chosen voice (create mode, once voices are loaded).
  React.useEffect(() => {
    if (!open || profile || !draft.voiceId || !voices || prefilled.current === draft.voiceId) return;
    const v = voices.find((x) => x.id === draft.voiceId);
    if (!v) return;
    prefilled.current = v.id;
    setDraft((d) => ({
      ...d,
      language: (VOICE_LANGUAGES as readonly string[]).includes(v.language) ? v.language : d.language,
      accent: v.accent,
      name: d.name || `${v.name} – ${v.speakingStyle}`,
    }));
  }, [open, profile, draft.voiceId, voices]);

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const setS = (patch: Partial<VoiceSettings>) => setDraft((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
  const voice = voices?.find((v) => v.id === draft.voiceId);
  const accentOptions = [...new Set([...(draft.accent ? [draft.accent] : []), ...VOICE_ACCENTS])];
  const emotionOptions = [...new Set([...VOICE_EMOTIONS, draft.settings.emotion])];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (draft.name.trim().length < 2) local.name = "Name must be at least 2 characters.";
    if (!draft.voiceId) local.voiceId = "Choose a voice.";
    setErrors(local);
    if (Object.keys(local).length) return;
    const body: VoiceProfileInput = {
      name: draft.name.trim(),
      description: draft.description.trim(),
      voiceId: draft.voiceId!,
      language: draft.language,
      accent: draft.accent,
      settings: draft.settings,
      // Rows left completely empty are ignored.
      pronunciation: draft.pronunciation.filter((r) => r.term.trim() || r.replacement.trim()),
    };
    const done = { onSuccess: () => onOpenChange(false) };
    if (profile) update.mutate({ id: profile.id, body }, done);
    else
      create.mutate(departmentId ? { ...body, departmentId } : body, {
        onSuccess: (p) => {
          onOpenChange(false);
          onCreated?.(p);
        },
      });
  };

  const fmt = (n: number, d = 2) => n.toFixed(d);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-2xl lg:max-w-5xl">
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate>
          <SheetHeader className="border-b border-border">
            <SheetTitle>{profile ? `Edit ${profile.name}` : "New voice profile"}</SheetTitle>
            <SheetDescription>A voice plus tuned settings and pronunciation rules that agents can reuse.</SheetDescription>
          </SheetHeader>
          <div className="grid min-h-0 flex-1 overflow-y-auto scrollbar-thin lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
            <div className="grid content-start gap-6 p-5">
              <section className="grid gap-4" aria-labelledby={`${id}-identity`}>
                <h3 id={`${id}-identity`} className="text-sm font-semibold">
                  Identity & voice
                </h3>
                <FormField label="Name" htmlFor={`${id}-name`} error={errors.name} required>
                  <Input id={`${id}-name`} value={draft.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} placeholder="Front Desk – Warm" />
                </FormField>
                <FormField label="Description" htmlFor={`${id}-desc`} error={errors.description}>
                  <Textarea id={`${id}-desc`} rows={2} maxLength={500} value={draft.description} onChange={(e) => set({ description: e.target.value })} placeholder="When to use this profile" />
                </FormField>
                <FormField label="Voice" htmlFor={`${id}-voice`} error={errors.voiceId} required>
                  <VoicePicker id={`${id}-voice`} value={draft.voiceId} onChange={(v) => set({ voiceId: v })} allowClear={false} aria-invalid={!!errors.voiceId} />
                </FormField>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label="Language" htmlFor={`${id}-lang`} error={errors.language}>
                    <ComboBox id={`${id}-lang`} value={draft.language} onChange={(v) => v && set({ language: v })} options={LANGUAGE_OPTIONS} allowClear={false} searchPlaceholder="Search languages…" />
                  </FormField>
                  <FormField label="Accent" htmlFor={`${id}-accent`} error={errors.accent}>
                    <Select value={draft.accent || undefined} onValueChange={(v) => set({ accent: v })}>
                      <SelectTrigger id={`${id}-accent`}>
                        <SelectValue placeholder="Choose an accent" />
                      </SelectTrigger>
                      <SelectContent>
                        {accentOptions.map((a) => (
                          <SelectItem key={a} value={a}>
                            {a}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>
                </div>
              </section>

              <section className="grid gap-4" aria-labelledby={`${id}-tuning`}>
                <div className="flex items-center justify-between gap-2">
                  <h3 id={`${id}-tuning`} className="text-sm font-semibold">
                    Tuning
                  </h3>
                  <Button type="button" size="xs" variant="ghost" leftIcon={<RotateCcw />} onClick={() => set({ settings: { ...DEFAULT_VOICE_SETTINGS, emotion: draft.settings.emotion } })}>
                    Reset to defaults
                  </Button>
                </div>
                <FormField label="Emotion" htmlFor={`${id}-emotion`} error={errors["settings.emotion"]}>
                  <Select value={draft.settings.emotion} onValueChange={(v) => setS({ emotion: v })}>
                    <SelectTrigger id={`${id}-emotion`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {emotionOptions.map((e) => (
                        <SelectItem key={e} value={e}>
                          {capitalize(e)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
                <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
                  <RangeField label="Pitch" min={-12} max={12} step={1} value={draft.settings.pitch} onChange={(v) => setS({ pitch: v })} format={(v) => `${v > 0 ? "+" : ""}${v} st`} hint={errors["settings.pitch"] ?? "Semitones"} />
                  <RangeField label="Speed" min={0.5} max={2} step={0.05} value={draft.settings.speed} onChange={(v) => setS({ speed: v })} format={(v) => `${fmt(v)}×`} hint={errors["settings.speed"]} />
                  <RangeField label="Stability" min={0} max={1} step={0.01} value={draft.settings.stability} onChange={(v) => setS({ stability: v })} hint={errors["settings.stability"] ?? "Higher = more consistent, lower = more expressive"} />
                  <RangeField label="Similarity" min={0} max={1} step={0.01} value={draft.settings.similarity} onChange={(v) => setS({ similarity: v })} hint={errors["settings.similarity"] ?? "How closely to match the original voice"} />
                  <RangeField label="Style exaggeration" min={0} max={1} step={0.01} value={draft.settings.style} onChange={(v) => setS({ style: v })} hint={errors["settings.style"]} />
                  <RangeField label="Volume" min={0} max={1} step={0.01} value={draft.settings.volume} onChange={(v) => setS({ volume: v })} format={(v) => `${Math.round(v * 100)}%`} hint={errors["settings.volume"]} />
                  <RangeField label="Pause between sentences" min={0} max={2000} step={50} value={draft.settings.pauseMs} onChange={(v) => setS({ pauseMs: v })} format={(v) => `${v} ms`} hint={errors["settings.pauseMs"]} />
                  <label className="flex items-center justify-between gap-3 self-start rounded-xl border border-border px-3 py-2.5">
                    <span>
                      <span className="block text-sm font-medium">Speaker boost</span>
                      <span className="block text-xs text-muted-foreground">Clearer, closer sound (slightly slower)</span>
                    </span>
                    <Switch checked={draft.settings.speakerBoost} onCheckedChange={(c) => setS({ speakerBoost: c })} aria-label="Speaker boost" />
                  </label>
                </div>
              </section>

              <section className="grid gap-3" aria-labelledby={`${id}-pron`}>
                <div>
                  <h3 id={`${id}-pron`} className="text-sm font-semibold">
                    Pronunciation
                  </h3>
                  <p className="text-xs text-muted-foreground">Applied before the global dictionary in Voice Settings.</p>
                </div>
                <PronunciationEditor value={draft.pronunciation} onChange={(r) => set({ pronunciation: r })} errors={errors} />
              </section>
            </div>

            <aside className="border-t border-border bg-muted/20 p-5 lg:border-l lg:border-t-0" aria-labelledby={`${id}-preview`}>
              <div className="grid gap-4 lg:sticky lg:top-0">
                <h3 id={`${id}-preview`} className="flex items-center gap-2 text-sm font-semibold">
                  <Sparkles className="size-4 text-primary" aria-hidden /> Live preview
                </h3>
                <Card padding="sm" className="gap-3">
                  {voice ? (
                    <div className="flex items-center gap-3">
                      <VoiceAvatar name={voice.name} gender={voice.gender} />
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{voice.name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {languageName(draft.language)} · {draft.accent || voice.accent}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">Choose a voice to preview it.</p>
                  )}
                  <dl className="grid grid-cols-3 gap-2 text-center [&>div]:min-w-0">
                    {[
                      ["Pitch", `${draft.settings.pitch > 0 ? "+" : ""}${draft.settings.pitch} st`],
                      ["Speed", `${fmt(draft.settings.speed)}×`],
                      ["Stability", fmt(draft.settings.stability)],
                    ].map(([k, v]) => (
                      <div key={k} className="rounded-lg bg-muted/50 px-2 py-1.5">
                        <dt className="text-2xs text-muted-foreground">{k}</dt>
                        <dd className="text-sm font-semibold tabular-nums">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </Card>
                <SpeechTester
                  id={`profile-editor-${profile?.id ?? "new"}`}
                  request={{ voiceId: draft.voiceId ?? undefined, settings: draft.settings, language: draft.language }}
                  defaultText={voice?.previewText ?? `Hello! Thanks for calling ${branding.name}. How can I help you today?`}
                  rows={4}
                  key={voice?.id ?? "none"}
                />
                <p className="text-xs text-muted-foreground">The preview uses your unsaved settings. Profile pronunciation rules apply once saved; global rules apply now.</p>
              </div>
            </aside>
          </div>
          <SheetFooter className="flex-row flex-wrap justify-end gap-2 border-t border-border">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {profile ? "Save profile" : "Create profile"}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
