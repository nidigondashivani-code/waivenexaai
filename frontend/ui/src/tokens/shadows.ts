/** Elevation scale. Use via Tailwind (`shadow-md`) or these CSS variables. */
export const shadows = {
  xs: "var(--shadow-xs)",
  sm: "var(--shadow-sm)",
  md: "var(--shadow-md)",
  lg: "var(--shadow-lg)",
  xl: "var(--shadow-xl)",
  "2xl": "var(--shadow-2xl)",
  glow: "var(--shadow-glow)",
  glowLg: "var(--shadow-glow-lg)",
} as const;

/** Recommended elevation per surface. */
export const elevation = {
  flat: "none",
  card: "sm",
  raised: "md",
  dropdown: "lg",
  dialog: "xl",
  toast: "lg",
} as const satisfies Record<string, keyof typeof shadows | "none">;
