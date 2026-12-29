import * as React from "react";
import { Label, Switch } from "@wavenexa/ui";
import { ComboBox } from "@/shared/views/components/pickers";
import { SectionCard } from "@/shared/views/components/display";
import { ChoiceGroup, RangeField } from "@/features/voice-platform/shared/views/components/controls";
import { VOICE_ACCENTS, VOICE_EMOTIONS } from "@/features/voice-platform/shared/models/constants";
import type { VoiceChangerSettings } from "@/features/voice-platform/shared/models/types";
import { CHANGER_AGES, CHANGER_GENDERS, CHANGER_LIMITS, CHANGER_STYLES, CHANGER_TONES } from "@/features/voice-platform/voice-changer/models/constants";

const emotionOptions = VOICE_EMOTIONS.map((e) => ({ value: e, label: e[0]!.toUpperCase() + e.slice(1) }));
const accentOptions = VOICE_ACCENTS.map((a) => ({ value: a, label: a }));

function SwitchRow({ id, label, hint, checked, onChange }: { id: string; label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <Label htmlFor={id}>{label}</Label>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

/** Every VoiceChangerSettings control. */
export function ControlsPanel({ value, onChange, action }: { value: VoiceChangerSettings; onChange: (v: VoiceChangerSettings) => void; action?: React.ReactNode }) {
  const set = <K extends keyof VoiceChangerSettings>(k: K, v: VoiceChangerSettings[K]) => onChange({ ...value, [k]: v });
  const signed = (v: number) => `${v > 0 ? "+" : ""}${v} st`;
  return (
    <SectionCard title="Voice controls" description="Changes apply instantly to the preview." action={action}>
      <div className="grid gap-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <RangeField label="Pitch" value={value.pitch} onChange={(v) => set("pitch", v)} min={CHANGER_LIMITS.pitch.min} max={CHANGER_LIMITS.pitch.max} step={1} format={signed} hint="Semitones up or down." />
          <RangeField label="Speed" value={value.speed} onChange={(v) => set("speed", v)} min={CHANGER_LIMITS.speed.min} max={CHANGER_LIMITS.speed.max} step={0.05} format={(v) => `${v.toFixed(2)}×`} hint="Files only; pitch is kept." />
        </div>

        <div className="grid gap-2">
          <Label>Tone</Label>
          <ChoiceGroup label="Tone" size="sm" value={value.tone} onChange={(v) => set("tone", v)} options={CHANGER_TONES} />
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <div className="grid gap-2">
            <Label>Gender conversion</Label>
            <ChoiceGroup label="Gender conversion" size="sm" value={value.gender} onChange={(v) => set("gender", v)} options={CHANGER_GENDERS} />
          </div>
          <div className="grid gap-2">
            <Label>Age</Label>
            <ChoiceGroup label="Age" size="sm" value={value.age} onChange={(v) => set("age", v)} options={CHANGER_AGES} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="changer-emotion">Emotion</Label>
            <ComboBox id="changer-emotion" value={value.emotion} onChange={(v) => set("emotion", v ?? "neutral")} options={emotionOptions} allowClear={false} placeholder="Neutral" />
            <p className="text-xs text-muted-foreground">Applied by the provider.</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="changer-accent">Accent</Label>
            <ComboBox id="changer-accent" value={value.accent} onChange={(v) => set("accent", v)} options={accentOptions} placeholder="Keep original" searchPlaceholder="Search accents…" emptyText="No accents" />
            <p className="text-xs text-muted-foreground">Needs provider speech-to-speech.</p>
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <RangeField label="Noise reduction" value={value.noiseReduction} onChange={(v) => set("noiseReduction", v)} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} hint="Band-limits and gates background noise." />
          <RangeField label="Enhancement" value={value.enhancement} onChange={(v) => set("enhancement", v)} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} hint="Compression and presence." />
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <RangeField label="Stability" value={value.stability ?? 0.65} onChange={(v) => set("stability", v)} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} hint="Consistency vs expressive variation." />
          <RangeField label="Similarity" value={value.similarity ?? 0.75} onChange={(v) => set("similarity", v)} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} hint="How closely output matches source voice." />
        </div>

        <div className="grid gap-5 sm:grid-cols-3">
          <RangeField label="Energy" value={value.energy ?? 0.5} onChange={(v) => set("energy", v)} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} hint="Vocal intensity and liveliness." />
          <RangeField label="Clarity" value={value.clarity ?? 0.7} onChange={(v) => set("clarity", v)} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} hint="Articulation and crispness." />
          <RangeField label="Accent strength" value={value.accentStrength ?? 0.5} onChange={(v) => set("accentStrength", v)} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} hint="Intensity of selected accent." />
        </div>

        <div className="grid gap-2">
          <Label>Voice style</Label>
          <ChoiceGroup label="Voice style" size="sm" value={value.voiceStyle ?? "conversational"} onChange={(v) => set("voiceStyle", v)} options={CHANGER_STYLES} />
        </div>

        <SwitchRow id="changer-echo" label="Echo removal" hint="Uses the browser's echo cancellation on the microphone." checked={value.echoRemoval} onChange={(v) => set("echoRemoval", v)} />
      </div>
    </SectionCard>
  );
}
