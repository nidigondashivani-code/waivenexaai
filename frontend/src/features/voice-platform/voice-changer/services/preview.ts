/**
 * The framework-free, Web-Audio-free half of the voice changer preview: engine state types, the
 * settings → pitch maths, the preview notes and the browser capability checks. Split from
 * ./audio-engine so the page can render without downloading the engine, which is loaded with a
 * dynamic import() only when the user starts the microphone or loads a file.
 */
import type { VoiceChangerSettings } from "@/features/voice-platform/shared/models/types";

/** Whether this browser has the Web Audio API. */
export function audioSupported(): boolean {
  return typeof window !== "undefined" && (typeof window.AudioContext !== "undefined" || "webkitAudioContext" in window);
}

/** Whether this browser can capture a microphone. */
export function micSupported(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

export type EngineSource = "none" | "microphone" | "file";

export interface EngineState {
  source: EngineSource;
  /** Audio is flowing (mic live, or file playing). */
  running: boolean;
  bypass: boolean;
  monitor: boolean;
  fileName: string | null;
  /** File position and length, seconds. */
  position: number;
  duration: number;
  error: string | null;
}

/** Semitone offset and EQ (low shelf, mid peak, high shelf in dB) of the gender / age conversions. */
export const GENDER_SHIFT: Record<VoiceChangerSettings["gender"], { pitch: number; eq: [number, number, number] }> = {
  none: { pitch: 0, eq: [0, 0, 0] },
  masculine: { pitch: -3, eq: [3, -2, -2] },
  feminine: { pitch: 3, eq: [-3, 2, 3] },
};
export const AGE_SHIFT: Record<VoiceChangerSettings["age"], { pitch: number; eq: [number, number, number] }> = {
  none: { pitch: 0, eq: [0, 0, 0] },
  younger: { pitch: 2, eq: [-2, 1, 3] },
  older: { pitch: -1.5, eq: [1, 2, -4] },
};

/** Total pitch shift in semitones applied by the engine (settings + gender/age). */
export function effectivePitch(s: VoiceChangerSettings): number {
  return Math.max(-12, Math.min(12, s.pitch + GENDER_SHIFT[s.gender].pitch + AGE_SHIFT[s.age].pitch));
}

/** Plain-language notes on how the current settings are previewed locally. */
export function previewNotes(s: VoiceChangerSettings, source: EngineSource): string[] {
  const notes: string[] = [];
  if (s.accent) notes.push(`Accent (${s.accent}) needs the provider's speech-to-speech: it isn't applied in the local preview.`);
  if (s.emotion && s.emotion !== "neutral") notes.push(`Emotion (${s.emotion}) is applied by the provider, not the local preview.`);
  if (source === "microphone" && s.speed !== 1) notes.push("Speed only applies to uploaded files: live audio can't be sped up.");
  if (s.echoRemoval && source === "file") notes.push("Echo removal for files runs on the provider; the local preview uses it for the microphone only.");
  if (Math.abs(effectivePitch(s)) > 6) notes.push("Large pitch shifts are approximated locally and may sound slightly grainy.");
  return notes;
}
