/**
 * Theme configuration.
 *
 * - `mode`    light | dark | system  (class strategy on <html>)
 * - `accent`  brand hue preset       (data-accent attribute on <html>)
 * - `radius`  global corner radius   (--radius)
 * - `tokens`  raw CSS-variable overrides for white-labelling
 */
export type ThemeMode = "light" | "dark" | "system";
export type ThemeAccent = "violet" | "blue" | "emerald" | "rose" | "amber";

export interface ThemeConfig {
  defaultMode: ThemeMode;
  accent: ThemeAccent;
  /** Corner radius in rem. 0.75 is the default; 0.375 = sharp, 1 = round. */
  radius: number;
  /** Arbitrary semantic token overrides, e.g. `{ "--primary": "#0f766e" }`. */
  tokens?: Partial<Record<`--${string}`, string>>;
}

export const defaultThemeConfig: ThemeConfig = {
  defaultMode: "system",
  accent: "violet",
  radius: 0.75,
};

export const themeAccents: { value: ThemeAccent; label: string; swatch: string }[] = [
  { value: "violet", label: "Violet", swatch: "#6557dc" },
  { value: "blue", label: "Blue", swatch: "#2f6fe4" },
  { value: "emerald", label: "Emerald", swatch: "#12996b" },
  { value: "rose", label: "Rose", swatch: "#dc3f6f" },
  { value: "amber", label: "Amber", swatch: "#d9820b" },
];

export const radiusPresets = [
  { value: 0.375, label: "Sharp" },
  { value: 0.75, label: "Default" },
  { value: 1, label: "Round" },
] as const;

/** Merge a partial config over the defaults. */
export function defineTheme(config: Partial<ThemeConfig> = {}): ThemeConfig {
  return { ...defaultThemeConfig, ...config, tokens: { ...defaultThemeConfig.tokens, ...config.tokens } };
}
