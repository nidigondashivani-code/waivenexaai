import { registerDecorator, type ValidationArguments, type ValidationOptions } from 'class-validator';
import { canonicalLanguageTag, isCountryCode, isCurrencyCode, isTimeZone } from '#app/utils/locale/reference-data.js';

function make(name: string, test: (v: unknown) => boolean, message: (args: ValidationArguments) => string) {
  return (options?: ValidationOptions) => (object: object, propertyName: string) =>
    registerDecorator({
      name,
      target: object.constructor,
      propertyName,
      options: { message, ...options },
      validator: {
        validate: (value: unknown) =>
          options?.each && Array.isArray(value) ? value.every(test) : test(value),
      },
    });
}

/** ISO 3166-1 alpha-2 country code, upper-case (e.g. "IN"). */
export const IsCountryCode = make('isCountryCode', isCountryCode, (a) => `${a.property} must be an ISO 3166-1 alpha-2 country code`);

/** IANA time zone (aliases accepted; stored canonicalised). */
export const IsTimeZone = make('isTimeZone', isTimeZone, (a) => `${a.property} must be a valid IANA time zone`);

/** ISO 4217 currency code, upper-case (e.g. "INR"). */
export const IsCurrencyCode = make('isCurrencyCode', isCurrencyCode, (a) => `${a.property} must be an ISO 4217 currency code`);

/** BCP 47 language tag naming a known language (e.g. "en", "pt-BR"). */
export const IsLanguageTag = make(
  'isLanguageTag',
  (v) => canonicalLanguageTag(v) !== null,
  (a) => `${a.property} must contain valid BCP 47 language tags`,
);

/** "HH:mm" 24-hour clock. */
export const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;
/** "#RRGGBB" */
export const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;
/** "YYYY-MM-DD" */
export const ISO_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
