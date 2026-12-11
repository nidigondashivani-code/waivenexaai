import { AppConfigService } from '../../src/config/app-config.service.js';
import { validateEnv, type EnvironmentVariables } from '../../src/config/env.validation.js';

/** Real AppConfigService backed by the validated test env plus overrides. */
export function makeConfig(overrides: Record<string, string | number | boolean> = {}): AppConfigService {
  const raw = { ...process.env, ...Object.fromEntries(Object.entries(overrides).map(([k, v]) => [k, String(v)])) };
  const env = validateEnv(raw);
  const configService = {
    get: <K extends keyof EnvironmentVariables>(key: K) => env[key],
  };
  return new AppConfigService(configService as never);
}
