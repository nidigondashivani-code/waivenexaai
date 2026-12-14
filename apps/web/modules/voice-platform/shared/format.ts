/** Formatting helpers for voice metrics. */

/** 754 → "12:34", 4000 → "1:06:40". */
export function formatDuration(totalSec: number | null | undefined): string {
  if (totalSec === null || totalSec === undefined || !Number.isFinite(totalSec)) return "—";
  const s = Math.max(0, Math.round(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** 95 → "1m 35s", 40 → "40s". */
export function formatDurationShort(totalSec: number | null | undefined): string {
  if (!totalSec || !Number.isFinite(totalSec)) return "0s";
  const s = Math.round(totalSec);
  const m = Math.floor(s / 60);
  return m ? `${m}m ${s % 60}s` : `${s}s`;
}

export const formatCurrency = (usd: number, digits = 2) =>
  new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(usd);

export const formatLatency = (ms: number | null | undefined) => (ms === null || ms === undefined ? "—" : ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);

/** 0.873 → "87.3%"; values above 1 are treated as percentages already. */
export const formatPercent = (v: number, digits = 1) => `${(v > 1 ? v : v * 100).toFixed(digits)}%`;

/** +12.5 → "+12.5%". */
export const formatDelta = (pct: number) => `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`;
