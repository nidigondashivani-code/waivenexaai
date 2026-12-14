import type { CheckInput, ProviderDefinition } from './integration-catalog.js';

const TIMEOUT_MS = 10_000;

export class IntegrationHttpError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
  }
}

/** Best-effort human message from the error bodies providers return. */
function providerMessage(body: any): string | null {
  if (!body || typeof body !== 'object') return typeof body === 'string' && body.length < 300 ? body : null;
  if (typeof body.error === 'object' && body.error) return body.error.message ?? body.error.description ?? null;
  return body.error_description ?? body.message ?? (typeof body.error === 'string' ? body.error : null) ?? body.detail ?? null;
}

async function readBody(res: Response): Promise<any> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text.slice(0, 500);
  }
}

/** fetch with a timeout; non-2xx and network failures become IntegrationHttpError. */
export async function requestJson(url: string, init: RequestInit = {}): Promise<any> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    const reason = (err as Error).name === 'TimeoutError' ? 'timed out' : (err as Error).message;
    throw new IntegrationHttpError(`Could not reach ${new URL(url).host}: ${reason}`, null);
  }
  const body = await readBody(res);
  if (!res.ok) {
    const msg = providerMessage(body);
    const auth = res.status === 401 || res.status === 403;
    throw new IntegrationHttpError(
      `${auth ? 'The provider rejected the credentials' : `The provider responded with HTTP ${res.status}`}${msg ? `: ${msg}` : ''}`,
      res.status,
    );
  }
  return body;
}

/** POST application/x-www-form-urlencoded, JSON response (OAuth token endpoints). */
export function postForm(url: string, form: Record<string, string | undefined>, headers: Record<string, string> = {}): Promise<any> {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(form)) if (v !== undefined) body.set(k, v);
  return requestJson(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', ...headers },
    body,
  });
}

/** Runs the provider's live check. Resolves with the account label; rejects with a readable error. */
export async function runCheck(def: ProviderDefinition, input: CheckInput): Promise<string | null> {
  if (!def.check) return null;
  const check = def.check(input);
  const body = await requestJson(check.url, check.init);
  return check.label ? check.label(body) : null;
}
