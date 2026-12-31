"use client";

import * as React from "react";
import * as PopoverPrimitive from "radix-ui/popover";
import * as TooltipPrimitive from "radix-ui/tooltip";
import { cn } from "../lib/utils";
import { floatingSurface } from "./dropdown-menu";

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;
export const PopoverClose = PopoverPrimitive.Close;

export function PopoverContent({ className, align = "center", sideOffset = 6, ...props }: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        className={cn(floatingSurface, "w-72 [overflow-wrap:anywhere] max-w-[min(calc(100vw-1.5rem),var(--radix-popover-content-available-width))] max-h-(--radix-popover-content-available-height) overflow-y-auto overscroll-contain origin-(--radix-popover-content-transform-origin) p-4 outline-none", className)}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}

export function TooltipProvider({ delayDuration = 200, ...props }: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return <TooltipPrimitive.Provider delayDuration={delayDuration} {...props} />;
}

export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export function TooltipContent({ className, sideOffset = 6, children, ...props }: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        collisionPadding={12}
        sideOffset={sideOffset}
        className={cn(
          "z-50 max-w-[min(20rem,var(--radix-tooltip-content-available-width))] [overflow-wrap:anywhere] origin-(--radix-tooltip-content-transform-origin) rounded-md bg-ink-900 px-2.5 py-1.5 text-xs font-medium text-ink-50 shadow-md dark:bg-ink-100 dark:text-ink-900",
          "animate-in fade-in-0 zoom-in-95 duration-150 ease-(--ease-standard) data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=closed]:duration-100 motion-reduce:animate-none",
          className,
        )}
        {...props}
      >
        {children}
        <TooltipPrimitive.Arrow className="fill-ink-900 dark:fill-ink-100" />
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}

/** Convenience wrapper: `<SimpleTooltip content="Copy"><Button/></SimpleTooltip>` */
export function SimpleTooltip({
  content,
  side,
  children,
  ...props
}: { content: React.ReactNode; side?: "top" | "right" | "bottom" | "left"; children: React.ReactNode } & React.ComponentProps<typeof TooltipPrimitive.Root>) {
  return (
    <Tooltip {...props}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side}>{content}</TooltipContent>
    </Tooltip>
  );
}
