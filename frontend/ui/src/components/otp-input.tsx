"use client";

import * as React from "react";
import { cn } from "../lib/utils";

export interface OtpInputProps {
  length?: number;
  value: string;
  onChange: (value: string) => void;
  /** Called once every slot is filled. */
  onComplete?: (value: string) => void;
  invalid?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  /** Digits only (default) or letters and digits. */
  mode?: "numeric" | "alphanumeric";
  className?: string;
  "aria-label"?: string;
}

/** Segmented one-time-code input with paste, autofill, arrow-key and backspace support. */
export function OtpInput({
  length = 6,
  value,
  onChange,
  onComplete,
  invalid,
  disabled,
  autoFocus,
  mode = "numeric",
  className,
  "aria-label": ariaLabel = "One-time code",
}: OtpInputProps) {
  const refs = React.useRef<(HTMLInputElement | null)[]>([]);
  const pattern = mode === "numeric" ? /[^0-9]/g : /[^0-9a-zA-Z]/g;
  const chars = Array.from({ length }, (_, i) => value[i] ?? "");

  const commit = (next: string) => {
    const clean = next.replace(pattern, "").slice(0, length);
    onChange(clean);
    if (clean.length === length) onComplete?.(clean);
    return clean;
  };

  const focus = (i: number) => refs.current[Math.max(0, Math.min(length - 1, i))]?.focus();

  return (
    <div role="group" aria-label={ariaLabel} className={cn("flex min-w-0 gap-1.5 min-[375px]:gap-2 sm:gap-2.5", className)}>
      {chars.map((ch, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={ch}
          disabled={disabled}
          autoFocus={autoFocus && i === 0}
          inputMode={mode === "numeric" ? "numeric" : "text"}
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`Character ${i + 1} of ${length}`}
          aria-invalid={invalid || undefined}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const typed = e.currentTarget.value.replace(pattern, "");
            if (!typed) return;
            if (typed.length > 1) {
              // Paste or SMS autofill into a single box.
              const incoming = typed.length >= length ? typed : value.slice(0, i) + typed;
              const clean = commit(incoming);
              focus(clean.length);
              return;
            }
            // Value is contiguous: typing past the end appends, otherwise replaces in place.
            const next = i >= value.length ? value + typed : value.slice(0, i) + typed + value.slice(i + 1);
            const clean = commit(next);
            focus(Math.min(i + 1, clean.length));
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace") {
              e.preventDefault();
              if (chars[i]) commit(value.slice(0, i) + value.slice(i + 1));
              else if (i > 0) {
                commit(value.slice(0, i - 1) + value.slice(i));
                focus(i - 1);
              }
            } else if (e.key === "ArrowLeft") {
              e.preventDefault();
              focus(i - 1);
            } else if (e.key === "ArrowRight") {
              e.preventDefault();
              focus(i + 1);
            }
          }}
          className={cn(
            "h-12 sm:h-14 w-full min-w-0 max-w-14 rounded-xl border border-input bg-surface text-center font-mono text-xl font-medium text-foreground shadow-xs outline-none",
            "transition-[border-color,box-shadow,transform] duration-150",
            "focus:scale-[1.04] focus:border-ring focus:ring-[3px] focus:ring-ring/20",
            ch && "border-primary/40 bg-primary-soft/30",
            "aria-invalid:border-destructive aria-invalid:bg-destructive/5 disabled:opacity-50",
          )}
        />
      ))}
    </div>
  );
}
