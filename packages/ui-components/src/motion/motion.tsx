"use client";

import * as React from "react";
import { motion, AnimatePresence, type HTMLMotionProps } from "framer-motion";
import { motionPresets, stagger, type MotionPreset } from "./variants";

export interface RevealProps extends Omit<HTMLMotionProps<"div">, "variants"> {
  /** Animation preset. Default `fadeUp`. */
  preset?: MotionPreset;
  /** Delay in seconds. */
  delay?: number;
  /** Animate when scrolled into view instead of on mount. */
  inView?: boolean;
}

/** Animates its content in with a preset (mount or scroll-into-view). */
export const Reveal = React.forwardRef<HTMLDivElement, RevealProps>(
  ({ preset = "fadeUp", delay = 0, inView = false, transition, ...props }, ref) => {
    const trigger = inView
      ? { whileInView: "visible" as const, viewport: { once: true, margin: "-60px" } }
      : { animate: "visible" as const };
    return (
      <motion.div
        ref={ref}
        initial="hidden"
        exit="exit"
        variants={motionPresets[preset]}
        transition={delay ? { delay, ...(transition ?? {}) } : transition}
        {...trigger}
        {...props}
      />
    );
  },
);
Reveal.displayName = "Reveal";

export interface StaggerProps extends Omit<HTMLMotionProps<"div">, "variants"> {
  /** Seconds between children. Default 0.06. */
  interval?: number;
  delay?: number;
  inView?: boolean;
}

/** Staggers the entrance of `<StaggerItem>` children. */
export const Stagger = React.forwardRef<HTMLDivElement, StaggerProps>(
  ({ interval = 0.06, delay = 0, inView = false, ...props }, ref) => {
    const trigger = inView
      ? { whileInView: "visible" as const, viewport: { once: true, margin: "-60px" } }
      : { animate: "visible" as const };
    return <motion.div ref={ref} initial="hidden" exit="exit" variants={stagger(interval, delay)} {...trigger} {...props} />;
  },
);
Stagger.displayName = "Stagger";

export interface StaggerItemProps extends Omit<HTMLMotionProps<"div">, "variants"> {
  preset?: MotionPreset;
}

export const StaggerItem = React.forwardRef<HTMLDivElement, StaggerItemProps>(({ preset = "fadeUp", ...props }, ref) => (
  <motion.div ref={ref} variants={motionPresets[preset]} {...props} />
));
StaggerItem.displayName = "StaggerItem";

/** Cross-fades between children keyed by `presenceKey` (e.g. multi-step forms). */
export function SwitchTransition({
  presenceKey,
  preset = "fadeUp",
  className,
  children,
}: {
  presenceKey: React.Key;
  preset?: MotionPreset;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={presenceKey} className={className} variants={motionPresets[preset]} initial="hidden" animate="visible" exit="exit">
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
