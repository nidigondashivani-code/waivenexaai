/** ElevenLabs JSON → provider-neutral shapes (and back, for voice settings). */
import type { ProviderVoice, VoiceAge, VoiceCategory, VoiceGender, VoiceQuality, VoiceSettings } from '#modules/voice-platform/models/interfaces/voice-provider.interface.js';
import { clamp } from '../utils/text.js';

/** The subset of the ElevenLabs voice object the platform reads. */
export interface ElevenLabsVoice {
  voice_id: string;
  name: string;
  category?: string | null;
  description?: string | null;
  preview_url?: string | null;
  labels?: Record<string, string | undefined | null> | null;
  verified_languages?: { language?: string; locale?: string | null; accent?: string | null; model_id?: string | null }[] | null;
  high_quality_base_model_ids?: string[] | null;
}

export interface ElevenLabsSubscription {
  tier?: string;
  status?: string;
  character_count?: number;
  character_limit?: number;
  next_character_count_reset_unix?: number;
  can_use_instant_voice_cloning?: boolean;
  can_use_professional_voice_cloning?: boolean;
  voice_limit?: number;
}

const GENDERS: Record<string, VoiceGender> = { male: 'male', female: 'female', neutral: 'neutral', 'non-binary': 'neutral', nonbinary: 'neutral' };

function age(label: string | undefined | null): VoiceAge {
  const v = (label ?? '').toLowerCase().replace(/[\s-]+/g, '_');
  if (v.startsWith('young')) return 'young';
  if (v === 'old' || v === 'elderly' || v === 'senior') return 'old';
  return 'middle_aged';
}

function category(c: string | null | undefined): VoiceCategory {
  switch (c) {
    case 'cloned':
      return 'cloned';
    case 'generated':
      return 'generated';
    case 'professional':
    case 'high_quality':
      return 'professional';
    case 'famous':
    case 'community':
      return 'community';
    default:
      return 'premade';
  }
}

const titleCase = (s: string) => s.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).trim();

/** ISO 639-1 + accent → BCP 47 best guess, e.g. ("en", "british") → "en-GB". */
function locale(lang: string | undefined | null, accent: string | undefined | null, explicit?: string | null): string {
  if (explicit && explicit.includes('-')) return explicit;
  const l = (lang ?? 'en').toLowerCase();
  const a = (accent ?? '').toLowerCase();
  if (l === 'en') {
    if (a.includes('british') || a.includes('english')) return 'en-GB';
    if (a.includes('australian')) return 'en-AU';
    if (a.includes('indian')) return 'en-IN';
    if (a.includes('irish')) return 'en-IE';
    return 'en-US';
  }
  const regions: Record<string, string> = { hi: 'hi-IN', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', pt: 'pt-BR', ar: 'ar-SA', ja: 'ja-JP', zh: 'zh-CN', it: 'it-IT', ta: 'ta-IN' };
  return regions[l] ?? l;
}

export function toProviderVoice(v: ElevenLabsVoice): ProviderVoice {
  const labels = Object.fromEntries(Object.entries(v.labels ?? {}).filter((e): e is [string, string] => typeof e[1] === 'string' && !!e[1]));
  const accent = labels.accent ?? v.verified_languages?.[0]?.accent ?? '';
  const primary = locale(labels.language ?? v.verified_languages?.[0]?.language, accent, v.verified_languages?.[0]?.locale);
  const languages = Array.from(new Set([primary, ...(v.verified_languages ?? []).map((l) => locale(l.language, l.accent, l.locale))]));
  const useCase = labels.use_case ?? labels['use case'] ?? '';
  const descriptive = labels.descriptive ?? labels.description ?? '';
  const cat = category(v.category);
  const quality: VoiceQuality = cat === 'professional' || (v.high_quality_base_model_ids?.length ?? 0) > 0 ? 'studio' : cat === 'premade' ? 'high' : 'standard';
  return {
    providerVoiceId: v.voice_id,
    name: v.name || 'Untitled voice',
    description: v.description?.trim() || [descriptive, useCase].filter(Boolean).map(titleCase).join(' · '),
    language: primary,
    languages,
    gender: GENDERS[(labels.gender ?? '').toLowerCase()] ?? 'neutral',
    age: age(labels.age),
    accent: accent ? titleCase(accent) : 'Neutral',
    category: cat,
    speakingStyle: useCase ? titleCase(useCase) : 'Conversational',
    emotions: descriptive ? [descriptive.toLowerCase()] : [],
    quality,
    tags: [descriptive, useCase].filter(Boolean).map((t) => t.toLowerCase().replace(/_/g, ' ')),
    labels,
    previewUrl: v.preview_url?.startsWith('https://') ? v.preview_url : null,
  };
}

/** Neutral settings → ElevenLabs `voice_settings`. Pitch and volume have no ElevenLabs equivalent. */
export function toVoiceSettings(s: Partial<VoiceSettings> | undefined) {
  if (!s) return undefined;
  const out: Record<string, number | boolean> = {};
  if (s.stability !== undefined) out.stability = clamp(s.stability, 0, 1);
  if (s.similarity !== undefined) out.similarity_boost = clamp(s.similarity, 0, 1);
  if (s.style !== undefined) out.style = clamp(s.style, 0, 1);
  if (s.speakerBoost !== undefined) out.use_speaker_boost = s.speakerBoost;
  if (s.speed !== undefined) out.speed = clamp(s.speed, 0.7, 1.2);
  return Object.keys(out).length ? out : undefined;
}

/** Readable message and status out of ElevenLabs' `detail` (string, object or validation array). */
export function errorDetail(body: unknown): { status: string | null; message: string | null } {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === 'string') return { status: null, message: detail };
  if (Array.isArray(detail)) {
    return { status: 'validation_error', message: detail.map((d) => (d as { msg?: string }).msg).filter(Boolean).join('; ') || null };
  }
  if (detail && typeof detail === 'object') {
    const d = detail as { status?: string; message?: string };
    return { status: d.status ?? null, message: d.message ?? null };
  }
  return { status: null, message: null };
}
