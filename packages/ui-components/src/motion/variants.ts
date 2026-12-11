import type { Transition, Variants } from "framer-motion";
import { duration, easing, spring } from "../tokens/motion";

export const transitions = {
  fast: { duration: duration.fast, ease: easing.standard },
  normal: { duration: duration.normal, ease: easing.standard },
  slow: { duration: duration.slow, ease: easing.standard },
  snappy: spring.snappy,
  gentle: spring.gentle,
  bouncy: spring.bouncy,
} satisfies Record<string, Transition>;

export const fade: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: transitions.normal },
  exit: { opacity: 0, transition: transitions.fast },
};

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: transitions.gentle },
  exit: { opacity: 0, y: 6, transition: transitions.fast },
};

export const fadeDown: Variants = {
  hidden: { opacity: 0, y: -12 },
  visible: { opacity: 1, y: 0, transition: transitions.gentle },
  exit: { opacity: 0, y: -6, transition: transitions.fast },
};

export const scaleIn: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  visible: { opacity: 1, scale: 1, transition: transitions.snappy },
  exit: { opacity: 0, scale: 0.98, transition: transitions.fast },
};

export const slideInLeft: Variants = {
  hidden: { opacity: 0, x: -24 },
  visible: { opacity: 1, x: 0, transition: transitions.gentle },
  exit: { opacity: 0, x: -16, transition: transitions.fast },
};

export const slideInRight: Variants = {
  hidden: { opacity: 0, x: 24 },
  visible: { opacity: 1, x: 0, transition: transitions.gentle },
  exit: { opacity: 0, x: 16, transition: transitions.fast },
};

/** Parent variant that staggers its children. */
export const stagger = (staggerChildren = 0.06, delayChildren = 0): Variants => ({
  hidden: {},
  visible: { transition: { staggerChildren, delayChildren } },
  exit: { transition: { staggerChildren: staggerChildren / 2, staggerDirection: -1 } },
});

/** Interaction presets for `whileHover` / `whileTap`. */
export const interactions = {
  lift: { whileHover: { y: -2 }, whileTap: { y: 0, scale: 0.99 }, transition: transitions.snappy },
  press: { whileTap: { scale: 0.97 }, transition: transitions.snappy },
  grow: { whileHover: { scale: 1.02 }, whileTap: { scale: 0.98 }, transition: transitions.snappy },
} as const;

export const motionPresets = { fade, fadeUp, fadeDown, scaleIn, slideInLeft, slideInRight } as const;
export type MotionPreset = keyof typeof motionPresets;
