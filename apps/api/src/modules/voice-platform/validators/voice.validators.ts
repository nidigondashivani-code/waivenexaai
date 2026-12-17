import { Transform } from 'class-transformer';
import { registerDecorator, type ValidationArguments, type ValidationOptions } from 'class-validator';

/** Accepted range of each numeric VoiceSettings field. */
export const SETTING_RANGES = {
  pitch: [-12, 12],
  speed: [0.5, 2],
  stability: [0, 1],
  similarity: [0, 1],
  style: [0, 1],
  volume: [0, 1],
  pauseMs: [0, 2000],
} as const;

const BOOLEAN_SETTINGS = ['speakerBoost'] as const;
const STRING_SETTINGS = ['emotion'] as const;
const KNOWN = new Set<string>([...Object.keys(SETTING_RANGES), ...BOOLEAN_SETTINGS, ...STRING_SETTINGS]);

/** Problems with a (partial) VoiceSettings object, empty when valid. */
export function voiceSettingsErrors(value: unknown, partial: boolean): string[] {
  if (value === undefined || value === null) return partial ? [] : ['settings are required'];
  if (typeof value !== 'object' || Array.isArray(value)) return ['settings must be an object'];
  const v = value as Record<string, unknown>;
  const errors: string[] = [];
  for (const key of Object.keys(v)) if (!KNOWN.has(key)) errors.push(`settings.${key} is not a voice setting`);
  for (const [key, [min, max]] of Object.entries(SETTING_RANGES)) {
    if (v[key] === undefined) {
      if (!partial) errors.push(`settings.${key} is required`);
      continue;
    }
    if (typeof v[key] !== 'number' || !Number.isFinite(v[key]) || (v[key] as number) < min || (v[key] as number) > max) {
      errors.push(`settings.${key} must be a number from ${min} to ${max}`);
    }
  }
  if (v.speakerBoost !== undefined && typeof v.speakerBoost !== 'boolean') errors.push('settings.speakerBoost must be a boolean');
  else if (v.speakerBoost === undefined && !partial) errors.push('settings.speakerBoost is required');
  if (v.emotion !== undefined && (typeof v.emotion !== 'string' || v.emotion.length > 40)) errors.push('settings.emotion must be a string of at most 40 characters');
  return errors;
}

/** Validates a VoiceSettings object (`partial`: every field optional). */
export function IsVoiceSettings(opts: { partial?: boolean } = {}, validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isVoiceSettings',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: (value: unknown) => voiceSettingsErrors(value, !!opts.partial).length === 0,
        defaultMessage: (args: ValidationArguments) => voiceSettingsErrors(args.value, !!opts.partial).join('; '),
      },
    });
}

/** Validates PronunciationRule[] (at most 200 rules). */
export function IsPronunciationRules(validationOptions?: ValidationOptions) {
  const ok = (r: unknown) => {
    if (!r || typeof r !== 'object') return false;
    const x = r as Record<string, unknown>;
    return (
      typeof x.id === 'string' && x.id.length <= 64 &&
      typeof x.term === 'string' && x.term.trim().length > 0 && x.term.length <= 100 &&
      typeof x.replacement === 'string' && x.replacement.length <= 200 &&
      (x.type === 'alias' || x.type === 'phoneme') &&
      (x.alphabet === null || x.alphabet === undefined || x.alphabet === 'ipa' || x.alphabet === 'cmu') &&
      typeof (x.caseSensitive ?? false) === 'boolean'
    );
  };
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isPronunciationRules',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: (value: unknown) => Array.isArray(value) && value.length <= 200 && value.every(ok),
        defaultMessage: () => 'pronunciation must be at most 200 rules of { id, term, replacement, type: alias|phoneme, alphabet: ipa|cmu|null, caseSensitive }',
      },
    });
}

/** `?x=a,b&x=c` → ['a', 'b', 'c'] */
export const ToList = () =>
  Transform(({ value }) => {
    if (value === undefined || value === null || value === '') return undefined;
    const list = (Array.isArray(value) ? value : [value]).flatMap((v) => String(v).split(',')).map((v) => v.trim()).filter(Boolean);
    return list.length ? list : undefined;
  });

/** "true" / "1" / true → true; "false" / "0" / false → false */
export const ToBool = () =>
  Transform(({ value }) => (value === undefined || value === '' ? undefined : value === true || value === 'true' || value === '1' ? true : value === false || value === 'false' || value === '0' ? false : value));

/** Multipart JSON field → parsed value (left as-is when it is not valid JSON, so the validator reports it). */
export const ParseJson = () =>
  Transform(({ value }) => {
    if (typeof value !== 'string') return value;
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  });
