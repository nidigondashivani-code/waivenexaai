"use client";

import * as React from "react";
import * as CheckboxPrimitive from "radix-ui/checkbox";
import * as SwitchPrimitive from "radix-ui/switch";
import * as RadioGroupPrimitive from "radix-ui/radio-group";
import { Check, Minus } from "lucide-react";
import { cn } from "../lib/utils";

export function Checkbox({ className, ...props }: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      className={cn(
        "peer grid size-4 shrink-0 place-items-center rounded-[5px] border border-ink-300 bg-surface shadow-xs outline-none transition-colors dark:border-ink-600",
        "focus-visible:ring-[3px] focus-visible:ring-ring/30",
        "data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground",
        "data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground",
        "aria-invalid:border-destructive disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="grid place-items-center animate-in zoom-in-50 duration-150">
        {props.checked === "indeterminate" ? <Minus className="size-3" strokeWidth={3} /> : <Check className="size-3" strokeWidth={3} />}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export function Switch({ className, size = "md", ...props }: React.ComponentProps<typeof SwitchPrimitive.Root> & { size?: "sm" | "md" }) {
  return (
    <SwitchPrimitive.Root
      data-size={size}
      className={cn(
        "peer inline-flex shrink-0 items-center rounded-full border border-transparent p-0.5 shadow-xs outline-none transition-colors",
        "h-6 w-10 data-[size=sm]:h-5 data-[size=sm]:w-8",
        "bg-ink-300 data-[state=checked]:bg-primary dark:bg-ink-700",
        "focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          "pointer-events-none block rounded-full bg-white shadow-sm transition-transform duration-200 ease-(--ease-emphasized)",
          "size-5 data-[state=checked]:translate-x-4",
          "in-data-[size=sm]:size-4 in-data-[size=sm]:data-[state=checked]:translate-x-3",
        )}
      />
    </SwitchPrimitive.Root>
  );
}

export function RadioGroup({ className, ...props }: React.ComponentProps<typeof RadioGroupPrimitive.Root>) {
  return <RadioGroupPrimitive.Root className={cn("grid gap-3", className)} {...props} />;
}

export function RadioGroupItem({ className, ...props }: React.ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return (
    <RadioGroupPrimitive.Item
      className={cn(
        "peer grid aspect-square size-4 shrink-0 place-items-center rounded-full border border-ink-300 bg-surface shadow-xs outline-none transition-colors dark:border-ink-600",
        "focus-visible:ring-[3px] focus-visible:ring-ring/30 data-[state=checked]:border-primary disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator className="size-2 rounded-full bg-primary animate-in zoom-in-50 duration-150" />
    </RadioGroupPrimitive.Item>
  );
}
