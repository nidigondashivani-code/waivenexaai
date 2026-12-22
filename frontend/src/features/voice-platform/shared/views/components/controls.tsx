import * as React from "react";
import { Label, cn } from "@wavenexa/ui";
import { Check } from "lucide-react";

/**
 * Labelled slider with its value. Keyboard accessible (native range input), the filled track shows
 * the value at a glance.
 */
export function RangeField({
  label,
  value,
  onChange,
  min,
  max,
  step = 0.01,
  format = (v) => v.toFixed(2),
  hint,
  disabled,
  id,
  className,
}: {
  label: React.ReactNode;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  format?: (v: number) => string;
  hint?: React.ReactNode;
  disabled?: boolean;
  id?: string;
  className?: string;
}) {
  const auto = React.useId();
  const inputId = id ?? auto;
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className={cn("grid gap-1.5", disabled && "opacity-60", className)}>
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={inputId} className="text-sm">
          {label}
        </Label>
        <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-semibold tabular-nums text-foreground">{format(value)}</span>
      </div>
      <input
        id={inputId}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-2 w-full cursor-pointer appearance-none rounded-full accent-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:cursor-not-allowed"
        style={{ background: `linear-gradient(to right, var(--color-primary) ${pct}%, var(--color-muted) ${pct}%)` }}
      />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export interface ChipOption<T extends string> {
  value: T;
  label: string;
  description?: string;
  icon?: React.ReactNode;
}

/** Selectable cards/chips: single (`value: T`) or multiple (`value: T[]`) selection. */
export function ChoiceGroup<T extends string>({
  options,
  value,
  onChange,
  multiple,
  columns = 3,
  size = "md",
  label,
  className,
}: {
  options: ChipOption<T>[];
  label?: string;
  columns?: 2 | 3 | 4;
  size?: "sm" | "md";
  className?: string;
} & ({ multiple: true; value: T[]; onChange: (v: T[]) => void } | { multiple?: false; value: T | null; onChange: (v: T) => void })) {
  const selected = (v: T) => (multiple ? (value as T[]).includes(v) : value === v);
  const toggle = (v: T) => {
    if (multiple) {
      const cur = value as T[];
      (onChange as (v: T[]) => void)(cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]);
    } else (onChange as (v: T) => void)(v);
  };
  const cols = { 2: "@md/choices:grid-cols-2", 3: "@md/choices:grid-cols-2 @2xl/choices:grid-cols-3", 4: "@md/choices:grid-cols-2 @4xl/choices:grid-cols-4" }[columns];
  return (
    <div role={multiple ? "group" : "radiogroup"} aria-label={label} className="@container/choices min-w-0">
      <div className={cn("grid grid-cols-1 gap-2", size === "md" ? cols : "@xs/choices:grid-cols-2 @lg/choices:grid-cols-3 @2xl/choices:grid-cols-4", className)}>
        {options.map((o) => {
          const on = selected(o.value);
          return (
            <button
              key={o.value}
              type="button"
              role={multiple ? "checkbox" : "radio"}
              aria-checked={on}
              onClick={() => toggle(o.value)}
              className={cn(
                "group relative flex min-w-0 items-start gap-3 rounded-xl border bg-surface text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30",
                size === "md" ? "p-3.5" : "px-3 py-2",
                on ? "border-primary bg-primary/5 shadow-sm ring-1 ring-primary/30" : "border-border hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm",
              )}
            >
              {o.icon && <span className={cn("mt-0.5 shrink-0", on ? "text-primary" : "text-muted-foreground")}>{o.icon}</span>}
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{o.label}</span>
                {o.description && size === "md" && <span className="mt-0.5 block text-xs text-muted-foreground">{o.description}</span>}
              </span>
              <span
                className={cn(
                  "flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors",
                  on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-surface",
                )}
                aria-hidden
              >
                {on && <Check className="size-3" />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
