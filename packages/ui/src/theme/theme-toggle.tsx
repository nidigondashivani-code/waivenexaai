"use client";

import * as React from "react";
import { AnimatePresence } from "framer-motion";
import * as m from "framer-motion/m";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "../lib/utils";
import { spring } from "../tokens/motion";
import { useTheme } from "./theme-provider";
import type { ThemeMode } from "./config";

/** Icon button that flips between light and dark with an animated sun/moon. */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedMode, setMode } = useTheme();
  const dark = resolvedMode === "dark";
  return (
    <button
      type="button"
      onClick={() => setMode(dark ? "light" : "dark")}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      className={cn(
        "relative grid size-9 place-items-center overflow-hidden rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30",
        className,
      )}
    >
      <AnimatePresence mode="wait" initial={false}>
        <m.span
          key={dark ? "moon" : "sun"}
          initial={{ y: 14, opacity: 0, rotate: -60 }}
          animate={{ y: 0, opacity: 1, rotate: 0 }}
          exit={{ y: -14, opacity: 0, rotate: 60 }}
          transition={spring.snappy}
          className="grid place-items-center"
        >
          {dark ? <Moon className="size-4" /> : <Sun className="size-4" />}
        </m.span>
      </AnimatePresence>
    </button>
  );
}

const modes: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

/** Segmented light / dark / system control. */
export function ThemeModeSelect({ className }: { className?: string }) {
  const { mode, setMode, mounted } = useTheme();
  const id = React.useId();
  return (
    <div role="radiogroup" aria-label="Color mode" className={cn("inline-flex gap-1 rounded-xl bg-muted p-1", className)}>
      {modes.map(({ value, label, icon: Glyph }) => {
        const active = mounted && mode === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setMode(value)}
            className={cn(
              "relative inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {active && (
              <m.span layoutId={`mode-${id}`} transition={spring.snappy} className="absolute inset-0 rounded-lg bg-surface shadow-sm dark:bg-surface-raised" />
            )}
            <Glyph className="relative size-3.5" />
            <span className="relative">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
