import { fileURLToPath } from "node:url";
import { config as loadDotenv } from 'dotenv';

/**
 * Loads .env.local, then .env, into process.env. Real environment variables win over both files.
 * Skipped in tests and in embedded mode, which must never pick up a developer's real database or keys.
 */
export function loadEnvFiles(): void {
  if (process.env.NODE_ENV === 'test' || process.env.WAVENEXA_EMBEDDED === '1') return;
  loadDotenv({ path: ['.env.local', '.env'].map(file => fileURLToPath(new URL('../../' + file, import.meta.url))), quiet: true });
}
