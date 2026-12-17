/**
 * Country / time zone / currency / language reference data derived from the runtime's ICU data
 * (Intl). No static tables to maintain; the same functions back both validation and the
 * /reference/* endpoints the frontend uses to fill its dropdowns.
 */

export interface Option {
  code: string;
  name: string;
}

export interface TimeZoneOption {
  code: string;
  /** Current UTC offset, e.g. "+05:30" */
  offset: string;
  /** e.g. "(UTC+05:30) Asia/Kolkata" */
  label: string;
}

const regionNames = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
const languageNames = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });
const currencyNames = new Intl.DisplayNames(['en'], { type: 'currency', fallback: 'none' });

/** User-assigned / pseudo / supranational codes that are not countries. */
const NON_COUNTRY = /^(AA|Q[M-Z]|X[A-Z]|ZZ|EU|EZ|UN)$/;

let countriesCache: Option[] | null = null;
export function listCountries(): Option[] {
  if (countriesCache) return countriesCache;
  const out: Option[] = [];
  for (let a = 65; a <= 90; a++) {
    for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      if (NON_COUNTRY.test(code)) continue;
      const name = regionNames.of(code);
      if (name && name !== code) out.push({ code, name });
    }
  }
  countriesCache = out.sort((x, y) => x.name.localeCompare(y.name));
  return countriesCache;
}

export function isCountryCode(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Z]{2}$/.test(value) && listCountries().some((c) => c.code === value);
}

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/**
 * V8/ICU reports CLDR's legacy names (e.g. "Asia/Calcutta"); prefer the current IANA names
 * users recognise. Both spellings are accepted as input.
 */
const MODERN_ZONE: Record<string, string> = {
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Rangoon': 'Asia/Yangon',
  'Europe/Kiev': 'Europe/Kyiv',
  'America/Godthab': 'America/Nuuk',
  'Atlantic/Faeroe': 'Atlantic/Faroe',
  'Pacific/Ponape': 'Pacific/Pohnpei',
  'Pacific/Truk': 'Pacific/Chuuk',
  'Pacific/Enderbury': 'Pacific/Kanton',
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'America/Indianapolis': 'America/Indiana/Indianapolis',
  'America/Louisville': 'America/Kentucky/Louisville',
};

/** Canonical (current IANA) name for an accepted zone, e.g. "Asia/Calcutta" -> "Asia/Kolkata". */
export function canonicalTimeZone(value: string): string {
  const resolved = new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone;
  return MODERN_ZONE[resolved] ?? resolved;
}

export function utcOffset(timeZone: string, at = new Date()): string {
  const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
    .formatToParts(at)
    .find((p) => p.type === 'timeZoneName')?.value;
  // "GMT+05:30" | "GMT" -> "+05:30" | "+00:00"
  const m = part?.match(/GMT([+-]\d{2}:\d{2})?/);
  return m?.[1] ?? '+00:00';
}

let tzCache: TimeZoneOption[] | null = null;
export function listTimeZones(): TimeZoneOption[] {
  if (tzCache) return tzCache;
  const zones = new Set([...Intl.supportedValuesOf('timeZone').map((z) => MODERN_ZONE[z] ?? z), 'UTC']);
  tzCache = [...zones]
    .map((code) => {
      const offset = utcOffset(code);
      return { code, offset, label: `(UTC${offset}) ${code.replace(/_/g, ' ')}` };
    })
    .sort((a, b) => a.offset.localeCompare(b.offset) || a.code.localeCompare(b.code));
  // Sort numerically by offset (string compare puts "-" before "+", and wrongly orders negatives).
  const minutes = (o: string) => {
    const [h = 0, m = 0] = o.slice(1).split(':').map(Number);
    return (o[0] === '-' ? -1 : 1) * (h * 60 + m);
  };
  tzCache.sort((a, b) => minutes(a.offset) - minutes(b.offset) || a.code.localeCompare(b.code));
  return tzCache;
}

let currencyCache: (Option & { symbol: string })[] | null = null;
export function listCurrencies(): (Option & { symbol: string })[] {
  if (currencyCache) return currencyCache;
  currencyCache = Intl.supportedValuesOf('currency')
    .map((code) => {
      const symbol =
        new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' })
          .formatToParts(0)
          .find((p) => p.type === 'currency')?.value ?? code;
      return { code, name: currencyNames.of(code) ?? code, symbol };
    })
    .sort((a, b) => a.code.localeCompare(b.code));
  return currencyCache;
}

export function isCurrencyCode(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Z]{3}$/.test(value) && Intl.supportedValuesOf('currency').includes(value);
}

/** Canonical BCP 47 tag, or null when the tag is malformed or names an unknown language. */
export function canonicalLanguageTag(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > 35) return null;
  try {
    const [tag] = Intl.getCanonicalLocales(value);
    if (!tag) return null;
    const name = languageNames.of(tag);
    return name && name !== tag ? tag : null;
  } catch {
    return null;
  }
}

/** Curated list for the language picker (any valid BCP 47 tag is still accepted by the API). */
export const COMMON_LANGUAGE_TAGS = [
  'ar', 'bn', 'de', 'en', 'en-GB', 'en-US', 'es', 'es-419', 'fa', 'fr', 'gu', 'he', 'hi', 'id', 'it',
  'ja', 'kn', 'ko', 'ml', 'mr', 'ms', 'nl', 'pa', 'pl', 'pt', 'pt-BR', 'ru', 'sv', 'sw', 'ta', 'te',
  'th', 'tr', 'uk', 'ur', 'vi', 'zh-Hans', 'zh-Hant',
];

export function listLanguages(): (Option & { nativeName: string; rtl: boolean })[] {
  return COMMON_LANGUAGE_TAGS.map((code) => {
    const locale = new Intl.Locale(code);
    const nativeName = new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code;
    const textInfo = (locale as unknown as { getTextInfo?: () => { direction: string }; textInfo?: { direction: string } });
    const direction = textInfo.getTextInfo?.().direction ?? textInfo.textInfo?.direction ?? 'ltr';
    return { code, name: languageNames.of(code) ?? code, nativeName, rtl: direction === 'rtl' };
  }).sort((a, b) => a.name.localeCompare(b.name));
}
