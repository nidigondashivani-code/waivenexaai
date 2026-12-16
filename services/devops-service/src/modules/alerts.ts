import type { Services } from '../app.ts';
import { badRequest } from '../http/errors.ts';
import type { Router } from '../http/router.ts';
import { body, requiredInt, requiredString } from '../http/validate.ts';

const LABEL_NAME = /^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/;
const LABEL_VALUE = /^[A-Za-z0-9_.:\-/ ]{1,128}$/;

export function register(router: Router, { alerts }: Services): void {
  /** Firing alerts. Filters: severity, service, category, environment; silenced=true includes silenced ones. */
  router.get('/alerts', { role: 'viewer' }, (ctx) => {
    const labels: Record<string, string> = {};
    for (const name of ['severity', 'service', 'category', 'environment']) {
      const value = ctx.query.get(name);
      if (!value) continue;
      if (!LABEL_VALUE.test(value)) throw badRequest('INVALID_QUERY', `${name} is invalid`);
      labels[name] = value;
    }
    return alerts.list({ active: true, silenced: ctx.query.get('silenced') === 'true', labels });
  });

  /** Silence matching alerts for a bounded time (max 7 days). Admin: silencing hides incidents from on-call. */
  router.post('/alerts/silences', { role: 'admin', audit: 'alert.silence' }, async (ctx) => {
    const b = body(ctx.body);
    const rawMatchers = b.matchers;
    if (!Array.isArray(rawMatchers) || rawMatchers.length === 0 || rawMatchers.length > 10) {
      throw badRequest('INVALID_BODY', 'matchers must be a list of 1–10 {name, value} objects');
    }
    const matchers = rawMatchers.map((m) => {
      const entry = body(m);
      return { name: requiredString(entry, 'name', LABEL_NAME), value: requiredString(entry, 'value', LABEL_VALUE) };
    });
    const durationMinutes = requiredInt(b, 'durationMinutes', 1, 7 * 24 * 60);
    const comment = requiredString(b, 'comment', /^[^\u0000-\u001f]+$/, 500);
    ctx.status = 201;
    return alerts.silence({ matchers, durationMinutes, comment, createdBy: ctx.principal.actor });
  });
}
