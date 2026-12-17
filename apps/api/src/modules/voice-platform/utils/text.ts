/** Provider-neutral text preparation applied before synthesis. */

export interface PronunciationRule {
  id: string;
  term: string;
  replacement: string;
  type: 'alias' | 'phoneme';
  alphabet: 'ipa' | 'cmu' | null;
  caseSensitive: boolean;
}

export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const escapeXmlAttr = (s: string) => s.replace(/[&"<>]/g, (c) => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[c]!);

/**
 * Applies pronunciation rules. Aliases replace the term; phonemes become SSML `<phoneme>` tags when
 * the provider understands them (otherwise the term is left as written).
 */
export function applyPronunciation(text: string, rules: readonly PronunciationRule[], opts: { phonemes?: boolean } = {}): string {
  let out = text;
  for (const rule of rules) {
    if (!rule?.term?.trim()) continue;
    const re = new RegExp(`\\b${escapeRegExp(rule.term)}\\b`, rule.caseSensitive ? 'g' : 'gi');
    if (rule.type === 'alias') out = out.replace(re, () => rule.replacement);
    else if (opts.phonemes) {
      out = out.replace(re, (m) => `<phoneme alphabet="${rule.alphabet ?? 'ipa'}" ph="${escapeXmlAttr(rule.replacement)}">${m}</phoneme>`);
    }
  }
  return out;
}

/** Adds an SSML break after each sentence (providers with `ssml_breaks`). */
export function applySentencePauses(text: string, pauseMs: number): string {
  if (!pauseMs || pauseMs <= 0) return text;
  const seconds = Math.min(pauseMs, 3000) / 1000;
  return text.replace(/([.!?])\s+(?=\S)/g, `$1 <break time="${seconds}s" /> `);
}

/** BCP 47 "en-US" → ISO 639-1 "en". */
export const languageCode = (bcp47: string | undefined | null) => (bcp47 ? bcp47.split('-')[0]!.toLowerCase() : undefined);

/** Collapses whitespace runs and strips control characters (keeps newlines as sentence breaks). */
export function normalizeText(text: string): string {
  return text
    // eslint-disable-next-line no-control-regex -- removing control characters is the point
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Splits long text into chunks of at most `max` characters for providers with a per-request limit,
 * preferring paragraph, then sentence, then clause, then word boundaries. Never splits a word unless
 * a single word is longer than `max`.
 */
export function chunkText(text: string, max: number): string[] {
  if (max < 1) throw new Error('chunk size must be positive');
  const clean = text.trim();
  if (clean.length <= max) return clean ? [clean] : [];
  const chunks: string[] = [];
  let rest = clean;
  while (rest.length > max) {
    const window = rest.slice(0, max + 1);
    const cut =
      lastBoundary(window, /\n\s*\n/g) ??
      lastBoundary(window, /[.!?…。！？]["')\]]*\s/g) ??
      lastBoundary(window, /[,;:—–]\s/g) ??
      lastBoundary(window, /\s/g) ??
      max;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks.filter(Boolean);
}

/** End index of the last match of `re` in `s` (ignoring matches in the first quarter, which make tiny chunks). */
function lastBoundary(s: string, re: RegExp): number | null {
  let end: number | null = null;
  for (const m of s.matchAll(re)) {
    const idx = m.index + m[0].length;
    if (idx > s.length / 4 && idx <= s.length - 1) end = idx;
  }
  return end;
}
