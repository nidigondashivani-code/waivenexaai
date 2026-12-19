import { BadRequestException } from '#app/utils/http-exceptions.js';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * `createdAt` range for log filters. A bare `to` date (YYYY-MM-DD) covers that whole day, so the
 * date pickers in the dashboard can send plain dates.
 */
export function dateRange(from?: string, to?: string): { gte?: Date; lte?: Date } | undefined {
  if (!from && !to) return undefined;
  const gte = from ? new Date(from) : undefined;
  let lte = to ? new Date(to) : undefined;
  if (lte && to && DATE_ONLY.test(to)) lte = new Date(lte.getTime() + 86_400_000 - 1);
  if (gte && lte && gte > lte) {
    throw new BadRequestException({ message: '"from" must be before "to"', code: 'INVALID_DATE_RANGE' });
  }
  return { ...(gte ? { gte } : {}), ...(lte ? { lte } : {}) };
}

/** Exports are capped so a single request cannot stream an unbounded table. */
export const EXPORT_LIMIT = 10_000;

export const exportFilename = (kind: string) => `${kind}-${new Date().toISOString().slice(0, 10)}.csv`;
