"use client";

import * as React from "react";
import { Avatar as AvatarPrimitive } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/utils";

const avatarVariants = cva("relative flex shrink-0 overflow-hidden", {
  variants: {
    size: { xs: "size-6 text-[9px]", sm: "size-8 text-2xs", md: "size-10 text-xs", lg: "size-12 text-sm", xl: "size-16 text-base" },
    shape: { circle: "rounded-full", square: "rounded-lg" },
  },
  defaultVariants: { size: "md", shape: "circle" },
});

export interface AvatarProps extends React.ComponentProps<typeof AvatarPrimitive.Root>, VariantProps<typeof avatarVariants> {
  src?: string;
  alt?: string;
  /** Used for the fallback initials and color. */
  name?: string;
  status?: "online" | "away" | "busy" | "offline";
}

const fallbackColors = ["bg-brand-600", "bg-sky-brand-500", "bg-success-600", "bg-[#d58a63]", "bg-ink-800", "bg-[#45a5b4]"];

export function initials(name = "") {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function colorFor(name = "") {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return fallbackColors[Math.abs(hash) % fallbackColors.length];
}

const statusColors = { online: "bg-success", away: "bg-warning", busy: "bg-destructive", offline: "bg-ink-400" } as const;

export function Avatar({ src, alt, name, size, shape, status, className, children, ...props }: AvatarProps) {
  return (
    <span className="relative inline-flex shrink-0">
      <AvatarPrimitive.Root className={cn(avatarVariants({ size, shape }), className)} {...props}>
        {children ?? (
          <>
            {src && <AvatarPrimitive.Image src={src} alt={alt ?? name ?? ""} className="aspect-square size-full object-cover" />}
            <AvatarPrimitive.Fallback className={cn("flex size-full items-center justify-center font-bold text-white", colorFor(name))}>
              {initials(name)}
            </AvatarPrimitive.Fallback>
          </>
        )}
      </AvatarPrimitive.Root>
      {status && (
        <span
          aria-label={status}
          className={cn("absolute bottom-0 right-0 size-2.5 rounded-full ring-2 ring-background", statusColors[status])}
        />
      )}
    </span>
  );
}

/** Overlapping stack of avatars with a "+N" overflow chip. */
export function AvatarGroup({ max = 4, children, className }: { max?: number; children: React.ReactNode; className?: string }) {
  const items = React.Children.toArray(children);
  const shown = items.slice(0, max);
  const extra = items.length - shown.length;
  return (
    <div className={cn("flex items-center -space-x-2.5 [&>span>span:first-child]:ring-2 [&>span>span:first-child]:ring-background", className)}>
      {shown}
      {extra > 0 && (
        <span className="relative grid size-8 place-items-center rounded-full bg-muted text-2xs font-bold text-muted-foreground ring-2 ring-background">
          +{extra}
        </span>
      )}
    </div>
  );
}
