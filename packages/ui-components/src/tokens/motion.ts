/** Motion tokens — shared by CSS (`--duration-*`, `--ease-*`) and Framer Motion. */
export const duration = {
  instant: 0.075,
  fast: 0.15,
  normal: 0.25,
  slow: 0.4,
} as const;

export const easing = {
  standard: [0.2, 0, 0, 1],
  emphasized: [0.3, 0, 0, 1.2],
  exit: [0.4, 0, 1, 1],
} as const satisfies Record<string, readonly [number, number, number, number]>;

export const spring = {
  /** UI controls: tabs indicator, toggles. */
  snappy: { type: "spring", stiffness: 520, damping: 38, mass: 0.8 },
  /** Panels, sidebars, cards. */
  gentle: { type: "spring", stiffness: 260, damping: 30 },
  /** Playful accents (badges, success states). */
  bouncy: { type: "spring", stiffness: 400, damping: 18 },
} as const;
