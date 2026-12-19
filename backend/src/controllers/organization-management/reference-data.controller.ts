import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { listCountries, listCurrencies, listLanguages, listTimeZones } from '#app/utils/locale/reference-data.js';

const CACHE = 'public, max-age=86400';

/** Dropdown data for country / time zone / currency / language pickers. */
export class ReferenceDataController {
  /** ISO 3166-1 countries, sorted by name */
  countries = async (_req: Request, res: Response): Promise<void> => {
    return reply(res.set('Cache-Control', CACHE), 200, listCountries());
  };

  /** IANA time zones with current UTC offset, sorted by offset */
  timezones = async (_req: Request, res: Response): Promise<void> => {
    return reply(res.set('Cache-Control', CACHE), 200, listTimeZones());
  };

  /** ISO 4217 currencies with symbol */
  currencies = async (_req: Request, res: Response): Promise<void> => {
    return reply(res.set('Cache-Control', CACHE), 200, listCurrencies());
  };

  /** Common languages (any valid BCP 47 tag is also accepted by the API) */
  languages = async (_req: Request, res: Response): Promise<void> => {
    return reply(res.set('Cache-Control', CACHE), 200, listLanguages());
  };
}
