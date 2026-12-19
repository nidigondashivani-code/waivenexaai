import { AppConfigService } from '#app/config/app-config.service.js';
import { validateEnv } from '#app/config/env.validation.js';

/** Real AppConfigService backed by the validated test env plus overrides. */
export function makeConfig(overrides: Record<string, string | number | boolean> = {}): AppConfigService {
  const raw = { ...process.env, ...Object.fromEntries(Object.entries(overrides).map(([k, v]) => [k, String(v)])) };
  const env = validateEnv(raw);
  return new AppConfigService(env);
}
