import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import type { LucideIcon, LucideProps } from "lucide-react";
import { cn } from "../lib/utils";

/** Icon size scale (px). Lucide icons are used throughout; stroke follows size for optical balance. */
export const iconSizes = { xs: 12, sm: 14, md: 16, lg: 20, xl: 24, "2xl": 32 } as const;
export type IconSize = keyof typeof iconSizes;

export interface IconProps extends Omit<LucideProps, "size"> {
  icon: LucideIcon;
  size?: IconSize;
  /** Accessible label; omit for decorative icons. */
  label?: string;
}

/** Renders a Lucide icon at a design-system size. `<Icon icon={Mail} size="lg" />` */
export function Icon({ icon: Glyph, size = "md", label, strokeWidth, className, ...props }: IconProps) {
  const px = iconSizes[size];
  return (
    <Glyph
      width={px}
      height={px}
      strokeWidth={strokeWidth ?? (px <= 14 ? 2.25 : px >= 24 ? 1.75 : 2)}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "img" : undefined}
      className={cn("shrink-0", className)}
      {...props}
    />
  );
}

const iconTileVariants = cva("inline-grid shrink-0 place-items-center", {
  variants: {
    tone: {
      primary: "bg-primary-soft text-primary-soft-foreground",
      neutral: "bg-muted text-muted-foreground",
      success: "bg-success/12 text-success-700 dark:text-success",
      warning: "bg-warning/15 text-warning-700 dark:text-warning",
      destructive: "bg-destructive/12 text-destructive",
      info: "bg-info/12 text-info-700 dark:text-info",
      solid: "bg-primary text-primary-foreground shadow-glow",
      gradient: "bg-brand-gradient text-white shadow-glow",
    },
    size: {
      xs: "size-6 rounded-md [&_svg]:size-3.5",
      sm: "size-8 rounded-lg [&_svg]:size-4",
      md: "size-10 rounded-xl [&_svg]:size-5",
      lg: "size-12 rounded-xl [&_svg]:size-6",
      xl: "size-16 rounded-2xl [&_svg]:size-7",
    },
  },
  defaultVariants: { tone: "primary", size: "md" },
});

export interface IconTileProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof iconTileVariants> {}

/** Tinted square holding an icon (feature lists, stat cards, dialogs). */
export function IconTile({ tone, size, className, ...props }: IconTileProps) {
  return <span className={cn(iconTileVariants({ tone, size }), className)} {...props} />;
}

/** WaveNexa brand mark (sound-wave bars on a gradient tile) with optional wordmark. */
export function Logo({
  size = "md",
  showWordmark = true,
  className,
}: {
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
  className?: string;
}) {
  const dims = { sm: "size-6 rounded-md gap-[1.5px] p-[5px]", md: "size-8 rounded-[9px] gap-[2px] p-[7px]", lg: "size-11 rounded-xl gap-[3px] p-[10px]" }[size];
  const text = { sm: "text-sm", md: "text-base", lg: "text-xl" }[size];
  return (
    <span className={cn("inline-flex items-center gap-2.5 font-extrabold tracking-tight text-foreground", className)}>
      <span aria-hidden className={cn("flex shrink-0 items-end justify-center bg-brand-gradient shadow-glow", dims)}>
        <span className="h-[45%] w-[3px] rounded-full bg-white/65" />
        <span className="h-[85%] w-[3px] rounded-full bg-white" />
        <span className="h-[65%] w-[3px] rounded-full bg-white/80" />
      </span>
      {showWordmark && (
        <span className={cn("leading-none", text)}>
          WaveNexa <span className="ml-0.5 align-top font-mono text-[0.55em] font-medium tracking-wider text-primary">AI</span>
        </span>
      )}
    </span>
  );
}
