import * as React from "react";
import { Check, X } from "lucide-react";
import { cn } from "../lib/utils";

export type PasswordScore = 0 | 1 | 2 | 3 | 4;

const levels: Record<PasswordScore, { label: string; bar: string; text: string }> = {
  0: { label: "Too weak", bar: "bg-destructive", text: "text-destructive" },
  1: { label: "Weak", bar: "bg-destructive", text: "text-destructive" },
  2: { label: "Fair", bar: "bg-warning", text: "text-warning-700 dark:text-warning" },
  3: { label: "Good", bar: "bg-success/80", text: "text-success-700 dark:text-success" },
  4: { label: "Strong", bar: "bg-success", text: "text-success-700 dark:text-success" },
};

export interface PasswordStrengthProps {
  /** 0–4, computed by the caller (auth API or a shared util). */
  score: PasswordScore;
  /** Requirement checklist to display. */
  requirements?: { label: string; met: boolean }[];
  /** Hide everything, e.g. while the field is empty. */
  hidden?: boolean;
  className?: string;
}

/** Presentational strength meter plus requirement checklist. */
export function PasswordStrength({ score, requirements, hidden, className }: PasswordStrengthProps) {
  if (hidden) return null;
  const level = levels[score];
  return (
    <div className={cn("space-y-2.5", className)} aria-live="polite">
      <div className="flex items-center gap-3">
        <div className="flex flex-1 gap-1">
          {[1, 2, 3, 4].map((step) => (
            <span key={step} className={cn("h-1 flex-1 rounded-full bg-muted transition-colors duration-300", score >= step && level.bar)} />
          ))}
        </div>
        <span className={cn("min-w-14 text-right font-mono text-2xs font-medium", level.text)}>{level.label}</span>
      </div>
      {requirements && requirements.length > 0 && (
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {requirements.map((req) => (
            <li
              key={req.label}
              className={cn("flex items-center gap-1.5 text-xs transition-colors", req.met ? "text-foreground" : "text-muted-foreground")}
            >
              <span className={cn("grid size-3.5 place-items-center rounded-full", req.met ? "bg-success text-white" : "bg-muted text-ink-400")}>
                {req.met ? <Check className="size-2.5" strokeWidth={3} /> : <X className="size-2.5" strokeWidth={3} />}
              </span>
              {req.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
