/** Provider-neutral text preparation applied before synthesis. */
import type { PronunciationRule } from "@/features/voice-platform/shared/models/types";

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Applies pronunciation rules. Aliases replace the term; phonemes become SSML `<phoneme>` tags
 * when the provider understands them (otherwise the term is left as written).
 */
export function applyPronunciation(text: string, rules: readonly PronunciationRule[], opts: { phonemes?: boolean } = {}): string {
  let out = text;
  for (const rule of rules) {
    if (!rule.term.trim()) continue;
    const re = new RegExp(`\\b${escapeRegExp(rule.term)}\\b`, rule.caseSensitive ? "g" : "gi");
    if (rule.type === "alias") out = out.replace(re, rule.replacement);
    else if (opts.phonemes) out = out.replace(re, (m) => `<phoneme alphabet="${rule.alphabet ?? "ipa"}" ph="${rule.replacement}">${m}</phoneme>`);
  }
  return out;
}

/** Adds an SSML break after each sentence (for providers with `ssml_breaks`). */
export function applySentencePauses(text: string, pauseMs: number): string {
  if (!pauseMs || pauseMs <= 0) return text;
  const seconds = Math.min(pauseMs, 3000) / 1000;
  return text.replace(/([.!?])\s+(?=\S)/g, `$1 <break time="${seconds}s" /> `);
}

export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** BCP 47 "en-US" → ISO 639-1 "en". */
export const languageCode = (bcp47: string | undefined) => (bcp47 ? bcp47.split("-")[0]!.toLowerCase() : undefined);
