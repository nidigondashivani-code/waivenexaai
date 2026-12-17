/** Provider responses are untrusted JSON: read them by path and check the type at the point of use. */

/** The value at a dot-separated path ("users.0.email"), or undefined when any step is missing. */
export function pick(value: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>((o, key) => (typeof o === 'object' && o !== null ? (o as Record<string, unknown>)[key] : undefined), value);
}

/** The first non-empty string found at one of the paths. */
export function pickText(value: unknown, ...paths: string[]): string | null {
  for (const path of paths) {
    const v = pick(value, path);
    if (typeof v === 'string' && v) return v;
  }
  return null;
}
