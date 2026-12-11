import * as React from "react";
import { Slot as SlotPrimitive } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/utils";

export const headingVariants = cva("font-display text-foreground text-balance", {
  variants: {
    size: {
      "display-xl": "text-5xl font-extrabold md:text-6xl lg:text-7xl",
      "display-lg": "text-4xl font-extrabold md:text-5xl lg:text-6xl",
      "display-md": "text-4xl font-extrabold md:text-5xl",
      h1: "text-3xl font-bold md:text-4xl",
      h2: "text-2xl font-bold md:text-3xl",
      h3: "text-xl font-bold md:text-2xl",
      h4: "text-lg font-bold",
      h5: "text-base font-bold",
      h6: "text-sm font-bold",
    },
  },
  defaultVariants: { size: "h2" },
});

type HeadingLevel = "h1" | "h2" | "h3" | "h4" | "h5" | "h6";

export interface HeadingProps extends React.HTMLAttributes<HTMLHeadingElement>, VariantProps<typeof headingVariants> {
  /** Semantic element; decoupled from visual `size`. */
  as?: HeadingLevel;
  asChild?: boolean;
}

export function Heading({ as, size, asChild, className, ...props }: HeadingProps) {
  const level: HeadingLevel = as ?? (size && /^h[1-6]$/.test(size) ? (size as HeadingLevel) : "h2");
  const Comp = asChild ? SlotPrimitive.Slot : level;
  return <Comp className={cn(headingVariants({ size }), className)} {...props} />;
}

export const textVariants = cva("", {
  variants: {
    size: { "2xs": "text-2xs", xs: "text-xs", sm: "text-sm", base: "text-base", lg: "text-lg", xl: "text-xl" },
    tone: {
      default: "text-foreground",
      muted: "text-muted-foreground",
      subtle: "text-ink-400",
      primary: "text-primary",
      success: "text-success",
      warning: "text-warning",
      destructive: "text-destructive",
      inherit: "",
    },
    weight: { regular: "font-normal", medium: "font-medium", semibold: "font-semibold", bold: "font-bold" },
  },
  defaultVariants: { size: "sm", tone: "default", weight: "regular" },
});

export interface TextProps extends React.HTMLAttributes<HTMLElement>, VariantProps<typeof textVariants> {
  as?: "p" | "span" | "div" | "label" | "small" | "strong";
  asChild?: boolean;
}

export function Text({ as = "p", asChild, size, tone, weight, className, ...props }: TextProps) {
  const Comp: React.ElementType = asChild ? SlotPrimitive.Slot : as;
  return <Comp className={cn(textVariants({ size, tone, weight }), className)} {...props} />;
}

/** Small uppercase mono label (section eyebrow). */
export function Eyebrow({ className, children, dot = true, ...props }: React.HTMLAttributes<HTMLSpanElement> & { dot?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-mono text-2xs font-medium uppercase tracking-[0.16em] text-primary", className)} {...props}>
      {dot && <span aria-hidden className="size-1.5 rounded-full border border-sky-brand-400" />}
      {children}
    </span>
  );
}

export function Code({ className, ...props }: React.HTMLAttributes<HTMLElement>) {
  return <code className={cn("rounded-sm bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-foreground", className)} {...props} />;
}

export function Kbd({ className, ...props }: React.HTMLAttributes<HTMLElement>) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center gap-0.5 rounded-xs border border-border bg-surface px-1 font-mono text-2xs font-medium text-muted-foreground shadow-xs",
        className,
      )}
      {...props}
    />
  );
}
