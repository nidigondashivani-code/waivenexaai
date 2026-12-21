import * as React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Progress, cn } from "@wavenexa/ui";
import { Check } from "lucide-react";
import { BUILDER_STEPS } from "@/features/voice-platform/agents/models/constants";

interface StepperProps {
  current: number;
  /** Highest step the agent has reached (steps up to it are clickable). */
  reached: number;
  onSelect: (step: number) => void;
  disabled?: boolean;
}

const canOpen = (step: number, reached: number, disabled?: boolean) => !disabled && step <= reached;

/** Desktop: vertical list with number / check, title and description. */
export function VerticalStepper({ current, reached, onSelect, disabled }: StepperProps) {
  const reduce = useReducedMotion();
  return (
    <nav aria-label="Builder steps">
      <ol className="relative grid gap-1">
        {BUILDER_STEPS.map((s, i) => {
          const done = s.step < current || (s.step <= reached && s.step !== current);
          const active = s.step === current;
          const enabled = canOpen(s.step, reached, disabled) || active;
          return (
            <li key={s.step} className="relative">
              {i < BUILDER_STEPS.length - 1 && (
                <span aria-hidden className={cn("absolute left-[19px] top-10 h-[calc(100%-1.75rem)] w-px", s.step < reached ? "bg-primary/40" : "bg-border")} />
              )}
              <button
                type="button"
                onClick={() => enabled && onSelect(s.step)}
                disabled={!enabled}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "relative flex w-full items-start gap-3 rounded-xl px-1.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30",
                  active ? "bg-primary/5" : enabled ? "hover:bg-muted/60" : "cursor-not-allowed opacity-55",
                )}
              >
                <span
                  className={cn(
                    "relative grid size-7 shrink-0 place-items-center rounded-full border text-xs font-bold tabular-nums transition-colors",
                    active ? "border-primary bg-primary text-primary-foreground shadow-glow" : done ? "border-primary/30 bg-primary-soft text-primary-soft-foreground" : "border-border bg-card text-muted-foreground",
                  )}
                >
                  {done && !active ? <Check className="size-3.5" aria-hidden /> : s.step}
                  {active && !reduce && (
                    <motion.span layoutId="builder-step-ring" className="absolute -inset-1 rounded-full ring-2 ring-primary/25" transition={{ type: "spring", stiffness: 380, damping: 32 }} />
                  )}
                </span>
                <span className="min-w-0 pt-0.5">
                  <span className={cn("block truncate text-sm font-semibold", active ? "text-foreground" : "text-foreground/90")}>{s.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{s.description}</span>
                </span>
                <span className="sr-only">{done ? "(completed)" : active ? "(current)" : ""}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Mobile: current step, progress and a row of dots. */
export function CompactStepper({ current, reached, onSelect, disabled }: StepperProps) {
  const step = BUILDER_STEPS[current - 1]!;
  return (
    <nav aria-label="Builder steps" className="grid gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="min-w-0 truncate text-sm font-semibold">
          <span className="text-muted-foreground">Step {current} of 10 · </span>
          {step.title}
        </p>
        <span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">{current * 10}%</span>
      </div>
      <Progress value={current * 10} className="h-1.5" aria-label="Builder progress" />
      <ol className="flex flex-wrap items-center justify-between gap-1">
        {BUILDER_STEPS.map((s) => {
          const active = s.step === current;
          const enabled = canOpen(s.step, reached, disabled) || active;
          return (
            <li key={s.step}>
              <button
                type="button"
                onClick={() => enabled && onSelect(s.step)}
                disabled={!enabled}
                aria-label={`Step ${s.step}: ${s.title}`}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "grid size-8 place-items-center rounded-full text-[10px] font-bold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30",
                  active ? "bg-primary text-primary-foreground" : s.step <= reached ? "bg-primary-soft text-primary-soft-foreground" : "bg-muted text-muted-foreground",
                )}
              >
                {s.step < current && s.step <= reached ? <Check className="size-3" aria-hidden /> : s.step}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
