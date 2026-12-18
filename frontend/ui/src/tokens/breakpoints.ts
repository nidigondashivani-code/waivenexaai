/** Responsive breakpoints in px. Mirrors `--breakpoint-*` (Tailwind `xs:`, `sm:` … `3xl:`). */
export const breakpoints = {
  xs: 480,
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  "2xl": 1536,
  "3xl": 1920,
} as const;

export type Breakpoint = keyof typeof breakpoints;

/** `min-width` media query for a breakpoint, e.g. `mediaUp("lg")` → "(min-width: 1024px)". */
export const mediaUp = (bp: Breakpoint) => `(min-width: ${breakpoints[bp]}px)`;
/** `max-width` media query just below a breakpoint. */
export const mediaDown = (bp: Breakpoint) => `(max-width: ${breakpoints[bp] - 0.02}px)`;
