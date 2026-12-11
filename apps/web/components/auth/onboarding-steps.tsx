import { Check } from "lucide-react";
import { cn } from "@wavenexa/ui-components";

export const ONBOARDING_STEPS = ["Account", "Organization", "Region", "Workspace", "Launch"] as const;

/** Progress indicator for sign-up → organization → region → workspace → launch. "Account" is done by the time it shows. */
export function OnboardingSteps({ current }: { current: number }) {
  return (
    <ol className="mb-8 flex items-center gap-2" aria-label="Setup progress">
      {ONBOARDING_STEPS.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className="flex flex-1 items-center gap-2 last:flex-none" aria-current={active ? "step" : undefined}>
            <span
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-full border font-mono text-2xs font-medium transition-colors duration-300",
                done && "border-primary bg-primary text-primary-foreground",
                active && "border-primary text-primary ring-4 ring-primary/10",
                !done && !active && "border-border text-muted-foreground",
              )}
            >
              {done ? <Check className="size-3" strokeWidth={3} aria-hidden /> : i + 1}
            </span>
            <span className={cn("hidden text-xs font-semibold md:inline", active ? "text-foreground" : "text-muted-foreground")}>
              {label}
              <span className="sr-only">{done ? " (done)" : active ? " (current)" : ""}</span>
            </span>
            {i < ONBOARDING_STEPS.length - 1 && <span aria-hidden className={cn("h-px flex-1 transition-colors duration-300", done ? "bg-primary" : "bg-border")} />}
          </li>
        );
      })}
    </ol>
  );
}
