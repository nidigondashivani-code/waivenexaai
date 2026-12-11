"use client";

import * as React from "react";
import { useInView, useReducedMotion } from "framer-motion";

/**
 * Steps 0..count through a looping sequence while the element is on screen.
 * With reduced motion it jumps straight to the final state and stays there.
 */
export function useSequence<T extends Element>(count: number, { interval = 1100, hold = 2600 } = {}) {
  const ref = React.useRef<T>(null);
  const inView = useInView(ref, { margin: "-80px" });
  const reduce = useReducedMotion();
  const [step, setStep] = React.useState(reduce ? count : 0);

  React.useEffect(() => {
    if (reduce) {
      setStep(count);
      return;
    }
    if (!inView) return;
    const delay = step >= count ? hold : interval;
    const t = window.setTimeout(() => setStep((s) => (s >= count ? 0 : s + 1)), delay);
    return () => window.clearTimeout(t);
  }, [step, inView, reduce, count, interval, hold]);

  return { ref, step, reduce: !!reduce };
}
