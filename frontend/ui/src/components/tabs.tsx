"use client";

import * as React from "react";
import * as TabsPrimitive from "radix-ui/tabs";
import * as m from "framer-motion/m";
import { cn } from "../lib/utils";
import { spring } from "../tokens/motion";

type TabsVariant = "pills" | "underline";
const TabsContext = React.createContext<{ value?: string; variant: TabsVariant; id: string }>({ variant: "pills", id: "" });

export interface TabsProps extends React.ComponentProps<typeof TabsPrimitive.Root> {
  variant?: TabsVariant;
}

/** Tabs with a Framer Motion indicator that glides between triggers. */
export function Tabs({ variant = "pills", value, defaultValue, onValueChange, className, ...props }: TabsProps) {
  const [internal, setInternal] = React.useState(defaultValue);
  const current = value ?? internal;
  const id = React.useId();
  return (
    <TabsContext.Provider value={{ value: current, variant, id }}>
      <TabsPrimitive.Root
        value={current}
        onValueChange={(v) => {
          setInternal(v);
          onValueChange?.(v);
        }}
        className={cn("flex min-w-0 flex-col gap-4", className)}
        {...props}
      />
    </TabsContext.Provider>
  );
}

export function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  const { variant } = React.useContext(TabsContext);
  return (
    <TabsPrimitive.List
      className={cn(
        "inline-flex w-fit max-w-full items-center overflow-x-auto overscroll-x-contain scrollbar-thin text-muted-foreground",
        variant === "pills" && "h-10 gap-1 rounded-xl bg-muted p-1",
        variant === "underline" && "h-10 w-full gap-6 border-b border-border",
        className,
      )}
      {...props}
    />
  );
}

export function TabsTrigger({ className, value, children, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  const ctx = React.useContext(TabsContext);
  const active = ctx.value === value;
  return (
    <TabsPrimitive.Trigger
      value={value}
      className={cn(
        "relative inline-flex h-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap text-sm font-semibold outline-none transition-colors",
        "hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:text-foreground",
        "[&_svg]:size-4 [&_svg]:shrink-0",
        ctx.variant === "pills" && "rounded-lg px-3",
        ctx.variant === "underline" && "px-0.5 data-[state=active]:text-primary",
        className,
      )}
      {...props}
    >
      {active && (
        <m.span
          layoutId={`tab-indicator-${ctx.id}`}
          transition={spring.snappy}
          className={cn(
            "absolute",
            ctx.variant === "pills" && "inset-0 rounded-lg bg-surface shadow-sm dark:bg-surface-raised",
            ctx.variant === "underline" && "inset-x-0 -bottom-px h-0.5 rounded-full bg-primary",
          )}
        />
      )}
      <span className="relative z-10 inline-flex items-center gap-1.5">{children}</span>
    </TabsPrimitive.Trigger>
  );
}

export function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn("outline-none data-[state=active]:animate-in data-[state=active]:fade-in-0 data-[state=active]:slide-in-from-bottom-1 data-[state=active]:duration-200 data-[state=active]:ease-(--ease-standard) motion-reduce:animate-none", className)} {...props} />;
}
