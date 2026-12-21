/** Question and filler words that match almost any passage. Only English: other languages keep every word. */
const STOPWORDS = new Set(
  ('a about am an and any are as at be been but by can could did do does for from get give had has have he hello help her hey hi him his how i if in into is it its ' +
    'just know like long many may me might more much my need no not of on or our out over please she should so some tell than thank thanks that the their them then there ' +
    'these they this those to too up us very want was we were what when where which who why will with would yes you your').split(' '),
);
const MAX_TERMS = 24;

/**
 * The words of a spoken question worth searching for, each with its simple singular or plural. The
 * index does not stem, so "plans" would otherwise miss "plan".
 */
export function keywordsOf(text: string): string[] {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const terms = new Set<string>();
  for (const w of words) {
    if (STOPWORDS.has(w) || (w.length < 2 && !/\p{N}|[^\x00-\x7F]/u.test(w))) continue;
    terms.add(w);
    if (/^[a-z]{4,}$/.test(w)) terms.add(w.endsWith('s') ? w.slice(0, -1) : `${w}s`);
    if (terms.size >= MAX_TERMS) break;
  }
  return [...terms];
}
