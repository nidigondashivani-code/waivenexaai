/**
 * Splits streamed model output into speakable pieces as it arrives, so each sentence can go to
 * text-to-speech while the model is still writing the next one.
 *
 * A piece ends at sentence punctuation followed by whitespace (or right after CJK punctuation), and
 * is at least `minChars` long: very short fragments sound choppy and cost a request each. Common
 * abbreviations ("Dr.", "e.g.") and decimals ("3.5") never end a piece. Text that runs past
 * `maxChars` without an ending is cut at the last comma, or else the last space.
 */
const ABBREVIATIONS = new Set(['mr', 'mrs', 'ms', 'dr', 'prof', 'sr', 'jr', 'st', 'vs', 'etc', 'e.g', 'i.e', 'approx', 'no', 'inc', 'ltd', 'co', 'sra', 'sr', 'dra']);
const LATIN_END = /[.!?…]["')\]]*$/;
const CJK_END = /[。！？]$/;

export class SentenceChunker {
  private buffer = '';

  constructor(
    private readonly minChars = 20,
    private readonly maxChars = 220,
  ) {}

  /** Adds streamed text; returns the pieces it completed (possibly none). */
  push(delta: string): string[] {
    this.buffer += delta;
    const out: string[] = [];
    let piece: string | null;
    while ((piece = this.next()) !== null) out.push(piece);
    return out;
  }

  /** Whatever is left once the stream ends. */
  flush(): string | null {
    const rest = this.buffer.trim();
    this.buffer = '';
    return rest || null;
  }

  private next(): string | null {
    for (let i = 0; i < this.buffer.length; i++) {
      const ch = this.buffer[i]!;
      const cjk = CJK_END.test(ch);
      // Latin punctuation needs the following whitespace to have arrived, so "3.5" and "e.g." stay whole.
      const latin = /[.!?…]/.test(ch) && /\s/.test(this.buffer[i + 1] ?? '');
      if (!cjk && !latin) continue;
      let end = i + 1;
      while (/["')\]]/.test(this.buffer[end] ?? '')) end++;
      const candidate = this.buffer.slice(0, end);
      if (latin && this.isAbbreviation(candidate)) continue;
      if (candidate.trim().length < this.minChars) continue;
      this.buffer = this.buffer.slice(end).replace(/^\s+/, '');
      return candidate.trim();
    }
    if (this.buffer.length > this.maxChars) {
      const window = this.buffer.slice(0, this.maxChars);
      const cut = Math.max(window.lastIndexOf(', '), window.lastIndexOf('; '));
      const at = cut > this.minChars ? cut + 1 : window.lastIndexOf(' ');
      if (at > 0) {
        const piece = this.buffer.slice(0, at).trim();
        this.buffer = this.buffer.slice(at).replace(/^\s+/, '');
        return piece;
      }
    }
    return null;
  }

  private isAbbreviation(text: string): boolean {
    if (!LATIN_END.test(text) || !text.trimEnd().endsWith('.')) return false;
    const word = /([\p{L}.]+)\.$/u.exec(text.trimEnd())?.[1]?.toLowerCase();
    return !!word && (ABBREVIATIONS.has(word) || /^\p{L}$/u.test(word));
  }
}
