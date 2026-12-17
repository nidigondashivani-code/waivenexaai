import * as React from "react";
import { cn } from "../lib/utils";
import { InViewGate } from "./in-view";
import type { MotionPreset } from "./variants";

/*
 * Entrance animations run in CSS (see "Entrance motion" in styles/globals.css), not in JavaScript: content is
 * visible in the server-rendered HTML and animates before, or without, hydration.
 */

/** Entrance presets: the shared motion presets plus `rise`, which moves without fading. */
export type RevealPreset = MotionPreset | "rise";

type DivProps = React.HTMLAttributes<HTMLDivElement>;

export interface RevealProps extends DivProps {
  /** Animation preset. Default `fadeUp`. Use `rise` for above-the-fold headlines so the text paints on the first frame. */
  preset?: RevealPreset;
  /** Delay in seconds. */
  delay?: number;
  /** Animate when scrolled into view instead of on mount. */
  inView?: boolean;
}

/** Animates its content in with a preset (mount or scroll-into-view). */
export function Reveal({ preset = "fadeUp", delay = 0, inView = false, style, ...props }: RevealProps) {
  const shared = { "data-reveal": preset, style: delay ? ({ "--reveal-delay": `${delay}s`, ...style } as React.CSSProperties) : style, ...props };
  return inView ? <InViewGate {...shared} /> : <div {...shared} />;
}

export interface StaggerProps extends DivProps {
  /** Seconds between children. Default 0.06. */
  interval?: number;
  delay?: number;
  inView?: boolean;
}

/** Staggers the entrance of `<StaggerItem>` children (by their position in this element). */
export function Stagger({ interval = 0.06, delay = 0, inView = false, style, ...props }: StaggerProps) {
  const shared = {
    "data-stagger": "",
    style: { "--stagger-interval": `${interval}s`, "--reveal-delay": `${delay}s`, ...style } as React.CSSProperties,
    ...props,
  };
  return inView ? <InViewGate {...shared} /> : <div {...shared} />;
}

export interface StaggerItemProps extends DivProps {
  preset?: RevealPreset;
}

export function StaggerItem({ preset = "fadeUp", ...props }: StaggerItemProps) {
  return <div data-reveal={preset} data-stagger-item="" {...props} />;
}

/** Fades between children keyed by `presenceKey` (e.g. multi-step forms). */
export function SwitchTransition({
  presenceKey,
  preset = "fadeUp",
  className,
  children,
}: {
  presenceKey: React.Key;
  preset?: RevealPreset;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div key={presenceKey} data-reveal={preset} className={cn(className)}>
      {children}
    </div>
  );
}
