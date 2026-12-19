/** Where the web app, API-key clients and health probes reach the API. */
export const API_PREFIX = '/api/v1';

/** Accounts and organizations in the `{ success, message, data }` format. */
export const ENVELOPE_PREFIX = '/api';

/** True for paths answered in the envelope format: under /api but not under /api/v1. */
export const isEnvelopePath = (path: string): boolean => /^\/api(?!\/v1(?:[/?]|$))(?:[/?]|$)/i.test(path);
