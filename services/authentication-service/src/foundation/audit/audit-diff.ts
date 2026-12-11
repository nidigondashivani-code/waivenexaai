/** Pure helpers for audit records (unit-tested, no Nest / Prisma imports). */

const REDACT = /(password|secret|hash|token|credential|recovery|Enc$)/i;
const IGNORE = new Set(['updatedAt', 'createdAt']);
export const REDACTED = '[redacted]';

type Plain = Record<string, unknown>;

/** JSON-safe copy of a row: Dates → ISO, nested objects kept, secrets redacted. */
export function sanitize(row: unknown): Plain | null {
  if (!row || typeof row !== 'object') return null;
  const out: Plain = {};
  for (const [k, v] of Object.entries(row as Plain)) {
    if (typeof v === 'function') continue;
    out[k] = REDACT.test(k) && v !== null && v !== undefined ? REDACTED : normalise(v);
  }
  return out;
}

function normalise(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'bigint') return v.toString();
  if (Array.isArray(v)) return v.map(normalise);
  if (v && typeof v === 'object') {
    const o: Plain = {};
    for (const [k, x] of Object.entries(v as Plain)) o[k] = normalise(x);
    return o;
  }
  return v;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export interface AuditDiff {
  oldValue: Plain | null;
  newValue: Plain | null;
  changedFields: string[];
}

/**
 * Field-level diff. CREATE → newValue only, DELETE → oldValue only, UPDATE → only the fields that
 * changed (timestamps ignored). Returns null for an UPDATE that changed nothing.
 */
export function diff(before: unknown, after: unknown): AuditDiff | null {
  const a = sanitize(before);
  const b = sanitize(after);
  if (!a && b) return { oldValue: null, newValue: b, changedFields: Object.keys(b).filter((k) => !IGNORE.has(k)) };
  if (a && !b) return { oldValue: a, newValue: null, changedFields: Object.keys(a).filter((k) => !IGNORE.has(k)) };
  if (!a || !b) return null;
  const changed = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !IGNORE.has(k) && !same(a[k], b[k]));
  if (changed.length === 0) return null;
  const pick = (o: Plain) => Object.fromEntries(changed.filter((k) => k in o).map((k) => [k, o[k]]));
  return { oldValue: pick(a), newValue: pick(b), changedFields: changed };
}
