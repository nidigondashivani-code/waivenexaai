"use client";

import * as React from "react";
import { LazyMotion } from "framer-motion";

const loadFeatures = () => import("./features").then((mod) => mod.default);

/**
 * Enables Framer Motion for the `m.*` components below it. The animation engine is downloaded after
 * the page is interactive; until then `m.*` elements render in their initial state.
 *
 * Wrap a layout that uses `m.*` or the design system's `Tabs`; the entrance components (`Reveal`, `Stagger`) don't need it.
 */
export function MotionFeatures({ children }: { children: React.ReactNode }) {
  return <LazyMotion features={loadFeatures}>{children}</LazyMotion>;
}
