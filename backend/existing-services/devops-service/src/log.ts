/**
 * One JSON object per line on stdout, the same shape as the WaiveNexa API (`level`, `time`, `msg`), so the
 * log pipeline parses every service the same way. `level` uses the API's vocabulary: log | warn | error | debug.
 */
type Level = 'debug' | 'info' | 'warn' | 'error';

const RANK: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const OUTPUT_LEVEL: Record<Level, string> = { debug: 'debug', info: 'log', warn: 'warn', error: 'error' };

let threshold: Level = 'info';
const base: Record<string, unknown> = {};

export function configureLogger(level: Level, fields: Record<string, unknown>): void {
  threshold = level;
  Object.assign(base, fields);
}

export function log(level: Level, msg: string, fields: Record<string, unknown> = {}): void {
  if (RANK[level] < RANK[threshold]) return;
  const { time, ...rest } = fields;
  const entry: Record<string, unknown> = { level: OUTPUT_LEVEL[level], time: typeof time === 'string' ? time : new Date().toISOString(), msg, ...base };
  for (const [key, value] of Object.entries(rest)) if (value !== undefined) entry[key] = value;
  process.stdout.write(`${JSON.stringify(entry)}\n`);
}
