export const fontFamily = {
  sans: "var(--font-sans)",
  display: "var(--font-display)",
  mono: "var(--font-mono)",
} as const;

/** Type scale — size / line-height / letter-spacing. Mirrors `--text-*` in styles/globals.css. */
export const fontSize = {
  "2xs": { size: "0.6875rem", lineHeight: "1rem" },
  xs: { size: "0.75rem", lineHeight: "1.125rem" },
  sm: { size: "0.875rem", lineHeight: "1.375rem" },
  base: { size: "1rem", lineHeight: "1.625rem" },
  lg: { size: "1.125rem", lineHeight: "1.75rem" },
  xl: { size: "1.25rem", lineHeight: "1.875rem" },
  "2xl": { size: "1.5rem", lineHeight: "2rem", letterSpacing: "-0.015em" },
  "3xl": { size: "1.875rem", lineHeight: "2.375rem", letterSpacing: "-0.02em" },
  "4xl": { size: "2.25rem", lineHeight: "2.75rem", letterSpacing: "-0.025em" },
  "5xl": { size: "3rem", lineHeight: "1.08", letterSpacing: "-0.035em" },
  "6xl": { size: "3.75rem", lineHeight: "1.04", letterSpacing: "-0.045em" },
  "7xl": { size: "4.5rem", lineHeight: "1", letterSpacing: "-0.055em" },
} as const;

export const fontWeight = {
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
  extrabold: 800,
} as const;

export type FontSizeToken = keyof typeof fontSize;
