import * as React from "react";
import { usePathname, Link } from "@/shared/controllers/router";
import { AppHeader, useBreakpoint, BreadcrumbTrail, Button, Kbd, SidebarTrigger, Tooltip, TooltipContent, TooltipTrigger } from "@wavenexa/ui";
import { Search, Sparkles } from "lucide-react";
import { breadcrumbFor } from "@/config/navigation";
import { routes } from "@/config/routes";
import { lazyOverlay } from "@/shared/views/components/lazy/lazy-loaders";
import { AppsLauncher, HelpMenu, UserMenu } from "./header/menus";
import { NotificationCenter } from "./header/notification-center";
import { QuickActions } from "./header/quick-actions";
import { OrganizationSwitcher, WorkspaceSwitcher } from "./header/switchers";
import { CreditBalanceWidget } from "@/components/credits/CreditBalanceWidget";
import { MountOnOpen } from "@/shared/views/components/lazy";

/*
 * The search palette and the assistant are only needed once someone opens them (click or Ctrl K / Ctrl J),
 * so their code is split out of the dashboard shell and fetched on first open, then kept mounted.
 */

const CommandPalette = lazyOverlay(() => import("./header/command-palette").then((m) => m.CommandPalette), (p) => p.open);
const AssistantPanel = lazyOverlay(() => import("./header/assistant-panel").then((m) => m.AssistantPanel), (p) => p.open);

/** Ctrl/⌘ + key, ignoring keystrokes typed into editable fields only when no modifier is held. */
function useHotkey(key: string, handler: () => void) {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === key) {
        e.preventDefault();
        handler();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [key, handler]);
}

/**
 * Sticky top navigation: sidebar toggle and breadcrumb; organization and workspace switchers;
 * global search (⌘/Ctrl K); quick actions; notifications; assistant (⌘/Ctrl J); apps; help; profile.
 */
export function DashboardTopbar() {
  const pathname = usePathname();
  const showBreadcrumb = pathname !== routes.workspaces && pathname !== `${routes.workspaces}/`;
  const showUtilities = useBreakpoint("xs");
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [assistantOpen, setAssistantOpen] = React.useState(false);
  useHotkey("k", React.useCallback(() => setSearchOpen((o) => !o), []));
  useHotkey("j", React.useCallback(() => setAssistantOpen((o) => !o), []));

  return (
    <>
      <AppHeader
        start={
          <>
            <SidebarTrigger />
            <span aria-hidden className="mx-1 hidden h-5 w-px bg-border @2xl/bar:block" />
            <div className="flex min-w-0 items-center gap-1 max-md:hidden [&>button]:min-w-0 [&>button]:shrink">
              <OrganizationSwitcher />
              <span aria-hidden className="text-muted-foreground/50">/</span>
              <WorkspaceSwitcher />
              {showBreadcrumb && <span aria-hidden className="mx-1 hidden h-5 w-px bg-border @2xl/bar:block" />}
            </div>
            {showBreadcrumb && (
              <BreadcrumbTrail
                items={breadcrumbFor(pathname)}
                renderLink={(item, children) => <Link href={item.href!}>{children}</Link>}
                className="hidden min-w-0 overflow-hidden xl:flex [&_li]:min-w-0 [&_li]:whitespace-nowrap [&_li:not(:last-child)]:shrink-[3] [&_li>*]:block [&_li>*]:truncate [&_ol]:min-w-0 [&_ol]:flex-nowrap [&_li>*]:min-w-0"
              />
            )}
          </>
        }
        end={
          <>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="hidden h-9 w-56 items-center gap-2 rounded-lg border border-input bg-surface px-3 text-sm text-muted-foreground shadow-xs transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 @6xl/bar:flex"
              aria-label="Search (Ctrl K)"
            >
              <Search className="size-4" aria-hidden />
              <span className="flex-1 text-left">Search…</span>
              <Kbd>Ctrl K</Kbd>
            </button>
            <Button variant="ghost" size="icon-sm" className="@6xl/bar:hidden" aria-label="Search" onClick={() => setSearchOpen(true)}>
              <Search />
            </Button>
            <CreditBalanceWidget />
            <QuickActions />
            <NotificationCenter />
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="Open assistant (Ctrl J)" onClick={() => setAssistantOpen(true)}>
                  <Sparkles className="text-primary" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Assistant · Ctrl J</TooltipContent>
            </Tooltip>
            {showUtilities && <AppsLauncher />}
            {showUtilities && <HelpMenu />}
            <UserMenu />
          </>
        }
      />
      <MountOnOpen open={searchOpen}>
        <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} />
      </MountOnOpen>
      <MountOnOpen open={assistantOpen}>
        <AssistantPanel open={assistantOpen} onOpenChange={setAssistantOpen} />
      </MountOnOpen>
    </>
  );
}
