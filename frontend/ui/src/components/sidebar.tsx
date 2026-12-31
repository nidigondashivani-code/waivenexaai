"use client";

import * as React from "react";
import * as SlotPrimitive from "radix-ui/slot";
import { ChevronRight, Menu, PanelLeft } from "lucide-react";
import { cn } from "../lib/utils";
import { useIsMobile } from "../hooks/use-media-query";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "./sheet";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./popover";

/* ── Context ─────────────────────────────────────────────────────────────── */

interface SidebarContextValue {
  collapsed: boolean;
  setCollapsed: (value: boolean) => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  openMobile: boolean;
  setOpenMobile: (value: boolean) => void;
  isMobile: boolean;
  toggle: () => void;
}

const SidebarContext = React.createContext<SidebarContextValue | null>(null);

export function useSidebar() {
  const ctx = React.useContext(SidebarContext);
  if (!ctx) throw new Error("useSidebar must be used within <SidebarProvider>");
  return ctx;
}

export interface SidebarProviderProps extends React.HTMLAttributes<HTMLDivElement> {
  defaultCollapsed?: boolean;
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  /** Keyboard shortcut (with Ctrl/⌘) that toggles the sidebar. Default "b". Pass null to disable. */
  shortcut?: string | null;
}

/** Holds sidebar state and lays out <Sidebar> + <SidebarInset> side by side. */
export function SidebarProvider({
  defaultCollapsed = false,
  collapsed: collapsedProp,
  onCollapsedChange,
  shortcut = "b",
  className,
  children,
  ...props
}: SidebarProviderProps) {
  const isMobile = useIsMobile();
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const [internal, setInternal] = React.useState(defaultCollapsed);
  const [openMobile, setOpenMobile] = React.useState(false);
  const collapsed = collapsedProp ?? internal;

  const setCollapsed = React.useCallback(
    (value: boolean) => {
      if (collapsedProp === undefined) setInternal(value);
      onCollapsedChange?.(value);
    },
    [collapsedProp, onCollapsedChange],
  );

  const toggle = React.useCallback(() => {
    if (isMobile) setOpenMobile((open) => !open);
    else setCollapsed(!collapsed);
  }, [isMobile, collapsed, setCollapsed]);

  React.useEffect(() => {
    if (!shortcut) return;
    const onKey = (e: KeyboardEvent) => {
      if (!e.repeat && !e.defaultPrevented && e.key.toLowerCase() === shortcut && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcut, toggle]);

  const value = React.useMemo(
    () => ({ triggerRef, collapsed, setCollapsed, openMobile, setOpenMobile, isMobile, toggle }),
    [collapsed, setCollapsed, openMobile, isMobile, toggle],
  );

  return (
    <SidebarContext.Provider value={value}>
      <TooltipProvider delayDuration={0}>
        <div className={cn("flex min-h-svh w-full", className)} {...props}>
          {children}
        </div>
      </TooltipProvider>
    </SidebarContext.Provider>
  );
}

/* ── Shell ───────────────────────────────────────────────────────────────── */

export interface SidebarProps extends React.HTMLAttributes<HTMLElement> {
  /** Expanded width in px. Default 256. */
  width?: number;
  /** Collapsed (icon rail) width in px. Default 72. */
  collapsedWidth?: number;
  /** Accessible name for the navigation landmark. */
  label?: string;
}

/** Desktop: sticky rail that animates between expanded and collapsed. Mobile: slide-in sheet. */
export function Sidebar({ width, collapsedWidth, label = "Main navigation", className, style, children, ...props }: SidebarProps) {
  const { triggerRef, collapsed, isMobile, openMobile, setOpenMobile } = useSidebar();

  if (isMobile) {
    return (
      <Sheet open={openMobile} onOpenChange={setOpenMobile}>
        <SheetContent side="left" onCloseAutoFocus={(event) => {
          if (triggerRef.current) {
            event.preventDefault();
            triggerRef.current.focus({ preventScroll: true });
          }
        }} className="data-[state=open]:duration-[260ms] data-[state=closed]:duration-200 motion-reduce:animate-none w-[min(90vw,20rem)] gap-0 border-sidebar-border bg-sidebar p-0 text-sidebar-foreground">
          <SheetTitle className="sr-only">{label}</SheetTitle>
          <SheetDescription className="sr-only">Navigate between sections</SheetDescription>
          <nav aria-label={label} data-collapsed={false} className="group/sidebar flex h-full min-h-0 flex-col">
            {children}
          </nav>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <aside
      data-collapsed={collapsed}
      aria-label={label}
      className={cn(
        "group/sidebar sticky top-0 z-30 flex h-dvh shrink-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar text-sidebar-foreground",
        "transition-[width] duration-[240ms] ease-(--ease-standard) motion-reduce:transition-none",
        className,
      )}
      style={{ width: collapsed ? (collapsedWidth ?? "var(--sidebar-width-collapsed, 72px)") : (width ?? "var(--sidebar-width, 256px)"), ...style }}
      {...props}
    >
      {children}
    </aside>
  );
}

export function SidebarHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex h-(--header-height) shrink-0 items-center gap-2 px-4 group-data-[collapsed=true]/sidebar:px-3.5", className)} {...props} />;
}

export function SidebarContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden overscroll-contain px-3 py-2 scrollbar-thin", className)} {...props} />;
}

export function SidebarFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("mt-auto flex shrink-0 flex-col gap-2 border-t border-sidebar-border p-3", className)} {...props} />;
}

export function SidebarSeparator({ className }: { className?: string }) {
  return <div role="separator" className={cn("mx-1 my-2 h-px bg-sidebar-border", className)} />;
}

export function SidebarGroup({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-0.5 py-1.5", className)} {...props} />;
}

export function SidebarGroupLabel({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex h-7 items-center whitespace-nowrap px-2.5 font-mono text-2xs font-medium uppercase tracking-[0.14em] text-ink-400 transition-[opacity,transform] duration-200 ease-(--ease-standard) motion-reduce:transition-none",
        "group-data-[collapsed=true]/sidebar:pointer-events-none group-data-[collapsed=true]/sidebar:-translate-x-1 group-data-[collapsed=true]/sidebar:opacity-0",
        className,
      )}
      {...props}
    />
  );
}

/** Accessible collapsible sidebar group powered by pure CSS grid-row transition. */
export function SidebarCollapsibleGroup({
  label,
  open,
  onToggle,
  collapsible = true,
  className,
  children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  collapsible?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const { collapsed, isMobile } = useSidebar();
  const panelId = React.useId();
  // Keep icon-rail links visible whenever the desktop sidebar is collapsed.
  const expanded = !collapsible || (collapsed && !isMobile) ? true : open;
  return (
    <div className={cn("flex flex-col gap-0.5 py-1.5", className)}>
      {collapsible ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={onToggle}
          className={cn(
            "group/section flex h-7 w-full items-center justify-between gap-2 whitespace-nowrap rounded-md px-2.5 text-left font-mono text-2xs font-medium uppercase tracking-[0.14em] text-ink-400 outline-none",
            "transition-[color,opacity,transform,background-color] duration-150 ease-(--ease-standard) hover:bg-sidebar-accent/45 hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring/40",
            "group-data-[collapsed=true]/sidebar:pointer-events-none group-data-[collapsed=true]/sidebar:-translate-x-1 group-data-[collapsed=true]/sidebar:opacity-0 motion-reduce:transition-none",
          )}
        >
          <span className="truncate">{label}</span>
          <ChevronRight
            aria-hidden
            data-open={expanded || undefined}
            className="nav-chevron size-3.5 shrink-0 text-ink-400/80 group-hover/section:text-sidebar-foreground"
          />
        </button>
      ) : (
        <SidebarGroupLabel>{label}</SidebarGroupLabel>
      )}
      <div id={panelId} data-open={expanded || undefined} className="nav-collapse" aria-hidden={!expanded}>
        <div className="min-h-0" inert={!expanded ? true : undefined}>
          {children}
        </div>
      </div>
    </div>
  );
}

export function SidebarMenu({ className, ...props }: React.HTMLAttributes<HTMLUListElement>) {
  return <ul className={cn("flex flex-col gap-0.5", className)} {...props} />;
}

export function SidebarMenuItem({ className, ...props }: React.LiHTMLAttributes<HTMLLIElement>) {
  return <li className={cn("relative", className)} {...props} />;
}

export interface SidebarMenuButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Render as the child (e.g. Next.js <Link>). The child should contain an icon and a <span> label. */
  asChild?: boolean;
  active?: boolean;
  /** Tooltip shown when the sidebar is collapsed. */
  tooltip?: React.ReactNode;
}

/**
 * Navigation item. Children: an icon followed by a `<span>` label (and optionally a <SidebarMenuBadge>).
 * Labels hide automatically when the sidebar is collapsed; the active item gets an animated highlight.
 */
export const SidebarMenuButton = React.forwardRef<HTMLButtonElement, SidebarMenuButtonProps>(
  ({ asChild, active, tooltip, className, children, onClick, ...props }, ref) => {
    const { collapsed, isMobile, setOpenMobile } = useSidebar();
    const Comp = asChild ? SlotPrimitive.Slot : "button";
    const button = (
      <Comp
        ref={ref}
        data-active={active || undefined}
        aria-current={active ? "page" : undefined}
        onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
          onClick?.(e);
          if (isMobile) setOpenMobile(false);
        }}
        className={cn(
          "nav-action relative isolate flex h-9 w-full items-center gap-3 overflow-hidden whitespace-nowrap rounded-lg px-2.5 text-left text-sm font-medium outline-none transition-colors",
          "text-sidebar-foreground hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground focus-visible:ring-[3px] focus-visible:ring-sidebar-ring/40",
          "data-[active]:font-semibold data-[active]:text-sidebar-accent-foreground data-[active]:bg-sidebar-accent data-[active]:hover:bg-sidebar-accent before:bg-sidebar-primary",
          "[&>svg]:size-[18px] [&>svg]:shrink-0 data-[active]:[&>svg]:text-sidebar-primary",
          "[&>span]:truncate [&>span]:transition-[opacity,transform] [&>span]:duration-200 [&>span]:ease-(--ease-standard) motion-reduce:[&>span]:transition-none",
          "group-data-[collapsed=true]/sidebar:[&>span]:-translate-x-1 group-data-[collapsed=true]/sidebar:[&>span]:opacity-0 group-data-[collapsed=true]/sidebar:[&>[data-badge]]:hidden",
          className,
        )}
        {...props}
      >
        {asChild ? <SlotPrimitive.Slottable>{children}</SlotPrimitive.Slottable> : children}
      </Comp>
    );

    if (!tooltip || !collapsed || isMobile) return button;
    return (
      <Tooltip>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent side="right">{tooltip}</TooltipContent>
      </Tooltip>
    );
  },
);
SidebarMenuButton.displayName = "SidebarMenuButton";

/** Count / status pill at the end of a menu button. */
export function SidebarMenuBadge({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      data-badge
      className={cn("ml-auto rounded-full bg-primary-soft px-1.5 py-px font-mono text-2xs font-medium text-primary-soft-foreground", className)}
      {...props}
    />
  );
}

/** Button that collapses the sidebar (desktop) or opens it (mobile). */
export function SidebarTrigger({ className, onClick, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { triggerRef, toggle, collapsed, isMobile, openMobile } = useSidebar();
  return (
    <button
      type="button"
      ref={triggerRef}
      aria-expanded={isMobile ? openMobile : !collapsed}
      aria-label={isMobile ? "Open navigation" : collapsed ? "Expand sidebar" : "Collapse sidebar"}
      onClick={(e) => {
        onClick?.(e);
        toggle();
      }}
      className={cn(
        "group/trigger grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition-[background-color,color,transform] duration-150 ease-(--ease-standard) hover:bg-muted hover:text-foreground active:scale-95 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30 motion-reduce:transition-none",
        className,
      )}
      {...props}
    >
      {isMobile ? (
        <Menu className="size-5 transition-transform duration-150 ease-(--ease-standard) group-hover/trigger:scale-105 motion-reduce:transition-none" />
      ) : (
        <PanelLeft className={cn("size-[18px] transition-transform duration-200 ease-(--ease-standard) motion-reduce:transition-none", collapsed && "rotate-180")} />
      )}
    </button>
  );
}

/** Main content column next to the sidebar. */
export function SidebarInset({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("relative flex min-w-0 flex-1 flex-col bg-background", className)} {...props} />;
}
