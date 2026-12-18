/** Voice changer options and ranges shared by the UI and the (mock) API. Plain data. */
import type { VoiceChangerSettings } from "@/features/voice-platform/shared/models/types";

export const DEFAULT_CHANGER_SETTINGS: VoiceChangerSettings = {
  pitch: 0,
  speed: 1,
  tone: "neutral",
  emotion: "neutral",
  gender: "none",
  age: "none",
  accent: null,
  noiseReduction: 0.3,
  echoRemoval: false,
  enhancement: 0.3,
};

export const CHANGER_LIMITS = {
  pitch: { min: -12, max: 12 },
  speed: { min: 0.5, max: 2 },
  noiseReduction: { min: 0, max: 1 },
  enhancement: { min: 0, max: 1 },
} as const;

export const CHANGER_TONES: { value: VoiceChangerSettings["tone"]; label: string; description: string }[] = [
  { value: "neutral", label: "Neutral", description: "No tone shaping" },
  { value: "warm", label: "Warm", description: "Fuller lows, softer highs" },
  { value: "bright", label: "Bright", description: "Crisp, airy highs" },
  { value: "deep", label: "Deep", description: "Strong low end" },
  { value: "soft", label: "Soft", description: "Gentle, rounded" },
];

export const CHANGER_GENDERS: { value: VoiceChangerSettings["gender"]; label: string; description: string }[] = [
  { value: "none", label: "Original", description: "Keep the speaker's voice" },
  { value: "masculine", label: "Masculine", description: "Lower pitch and formants" },
  { value: "feminine", label: "Feminine", description: "Higher pitch and formants" },
];

export const CHANGER_AGES: { value: VoiceChangerSettings["age"]; label: string; description: string }[] = [
  { value: "none", label: "Original", description: "Keep the speaker's age" },
  { value: "younger", label: "Younger", description: "Brighter, slightly higher" },
  { value: "older", label: "Older", description: "Darker, slightly lower" },
];

export const PRESET_NAME_MAX = 60;
export const PRESET_DESCRIPTION_MAX = 240;
