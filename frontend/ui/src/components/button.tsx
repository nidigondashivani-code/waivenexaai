import * as React from "react";
import * as SlotPrimitive from "radix-ui/slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/utils";
import { Spinner } from "./spinner";

export const buttonVariants = cva(
  [
    "relative inline-flex max-w-full shrink-0 items-center justify-center gap-2 whitespace-normal [overflow-wrap:anywhere] font-semibold select-none",
    "transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-(--ease-standard)",
    "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
    "disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50",
    "active:scale-[0.98] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ],
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-foreground shadow-glow hover:-translate-y-px hover:shadow-glow-lg hover:brightness-105",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/70",
        outline: "border border-input bg-surface text-foreground shadow-xs hover:bg-muted hover:border-ink-300 dark:hover:border-ink-700",
        ghost: "text-foreground hover:bg-muted",
        soft: "bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft/70",
        destructive: "bg-destructive text-destructive-foreground shadow-xs hover:bg-destructive/90 focus-visible:ring-destructive/40",
        success: "bg-success text-success-foreground shadow-xs hover:bg-success/90",
        gradient: "bg-brand-gradient text-white shadow-glow hover:-translate-y-px hover:shadow-glow-lg",
        link: "text-primary underline-offset-4 hover:underline active:scale-100",
      },
      size: {
        xs: "min-h-7 rounded-sm px-2.5 text-xs [&_svg:not([class*='size-'])]:size-3.5",
        sm: "min-h-8 rounded-md px-3 text-xs",
        md: "min-h-10 rounded-lg px-4 text-sm",
        lg: "min-h-12 rounded-lg px-5 text-sm",
        xl: "min-h-14 rounded-xl px-7 text-base",
        icon: "size-10 rounded-lg",
        "icon-sm": "size-8 rounded-md",
        "icon-lg": "size-12 rounded-lg",
      },
      fullWidth: { true: "w-full" },
    },
    compoundVariants: [{ variant: "link", className: "h-auto min-h-0 px-0" }],
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  /** Render as the child element (e.g. a Next.js <Link>). */
  asChild?: boolean;
  /** Shows a spinner and disables the button. */
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, fullWidth, asChild = false, loading = false, leftIcon, rightIcon, disabled, children, ...props }, ref) => {
    const classes = cn(buttonVariants({ variant, size, fullWidth }), className);
    if (asChild) {
      return (
        <SlotPrimitive.Slot ref={ref} className={classes} {...props}>
          {leftIcon}
          <SlotPrimitive.Slottable>{children}</SlotPrimitive.Slottable>
          {rightIcon}
        </SlotPrimitive.Slot>
      );
    }
    return (
      <button ref={ref} className={classes} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
        {loading ? <Spinner size="sm" /> : leftIcon}
        {children}
        {!loading && rightIcon}
      </button>
    );
  },
);
Button.displayName = "Button";
