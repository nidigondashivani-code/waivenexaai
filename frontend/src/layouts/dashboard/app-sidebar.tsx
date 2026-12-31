import { branding } from "@/config/branding";
import { Logo } from "@/components/branding/Logo";
import * as React from "react";
import { usePathname, useRouter, Link } from "@/shared/controllers/router";
import {
  Sidebar,
  SidebarCollapsibleGroup,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
  useBreakpoint,
} from "@wavenexa/ui";
import { dashboardNav, isNavItemActive, isVoicePath, secondaryNav, visibleNav, voiceNav, type NavItem } from "@/config/navigation";
import { isAllowedWhileLocked, routes } from "@/config/routes";
import { isKnowledgePath, knowledgeNav, knowledgePath } from "@/features/knowledge-platform/models/constants/navigation";
import { SiteIcon } from "@/shared/views/icons";
import { useAuth } from "@/controllers/providers/auth-provider";
import { useConfirm } from "@/shared/views/components/confirm-dialog";
import { useAppRole } from "@/shared/services/hooks/use-app-role";
import { useOrg } from "@/shared/services/hooks/use-organization";
import { usePlanCapabilities, type PlanCapabilities } from "@/features/foundation/billing/services/api";
import { AppsLauncher, HelpMenu } from "./header/menus";
import { useDashboardLock } from "./subscription-gate";
import { OrganizationSwitcher, WorkspaceSwitcher } from "./header/switchers";

type AppRouter = ReturnType<typeof useRouter>;

function lockedBadge(href: string, caps: PlanCapabilities | null | undefined): string | null {
  if (!caps) return null;
  if (href === routes.voice.cloning && !caps.voiceCloningEnabled) return "Pro";
  if ((href === routes.voice.workflow || href === routes.voice.calls || href === routes.voice.recordings) && !caps.automationEnabled) return "Pro";
  if ((href === routes.apiKeys || href === routes.developer) && !caps.apiAccessEnabled) return "Pro";
  return null;
}

const NavLink = React.memo(function NavLink({ item, active, router, caps }: { item: NavItem; active: boolean; router: AppRouter; caps: PlanCapabilities | null | undefined }) {
  const hover = React.useRef<number | undefined>(undefined);
  const cancel = React.useCallback(() => window.clearTimeout(hover.current), []);
  React.useEffect(() => cancel, [cancel, item.href]);
  const badge = lockedBadge(item.href, caps);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild active={active} tooltip={badge ? `${item.label} (${badge} plan)` : item.label}>
        <Link
          href={item.href}
          prefetch={false}
          onPointerEnter={(event) => {
            cancel();
            if (event.pointerType === "mouse") hover.current = window.setTimeout(() => router.prefetch(item.href), 100);
          }}
          onPointerLeave={cancel}
          onPointerCancel={cancel}
          onFocus={() => router.prefetch(item.href)}
        >
          <SiteIcon name={item.icon} />
          <span className="flex-1 truncate">{item.label}</span>
          {badge && (
            <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
              {badge}
            </span>
          )}
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
});

function LogoutItem() {
  const router = useRouter();
  const { logout } = useAuth();
  const confirm = useConfirm();
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        tooltip="Logout"
        className="text-muted-foreground hover:text-destructive"
        onClick={() =>
          confirm({
            title: `Log out of ${branding.name}?`,
            description: "You'll need to sign in again to open the dashboard.",
            confirmLabel: "Log out",
            onConfirm: async () => {
              await logout();
              router.replace(routes.login);
            },
          })
        }
      >
        <SiteIcon name="LogOut" />
        <span>Logout</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

// Reuse the existing item permissions when promoting voice tools to the dashboard.
const featured = [
  routes.dashboard, routes.voice.sector, routes.voice.agents, routes.voice.root, routes.voice.conversations,
  knowledgePath, routes.voice.workflow, routes.integrations, routes.voice.analytics, routes.settings,
];
const destinations: NavItem[] = [
  ...dashboardNav.flatMap((section) => section.items),
  ...voiceNav.flatMap((section) => section.items),
  { label: "Knowledge Intelligence", href: knowledgePath, icon: "BookOpen", permission: "knowledge:read" },
];
const overview = featured.flatMap((href) => {
  const item = destinations.find((entry) => entry.href === href);
  if (!item) return [];
  if (href === routes.voice.root) return [{ ...item, label: "Voice Studio", icon: "AudioLines" as const }];
  if (href === routes.voice.analytics) return [{ ...item, label: "Analytics" }];
  return [item];
});
const homeSections = [
  { id: "overview", label: branding.platform, items: overview },
  ...dashboardNav.map((section) => ({
    ...section,
    items: section.items.filter((item) => !featured.some((href) => href === item.href)),
  })),
];

const upgradeItem: NavItem = { label: "Upgrade plan", href: routes.subscriptionRequired, icon: "Lock", description: "Choose a plan to unlock the dashboard" };

export const AppSidebar = React.memo(function AppSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const compact = !useBreakpoint("xs");
  const { collapsed, isMobile, setOpenMobile } = useSidebar();
  React.useEffect(() => setOpenMobile(false), [pathname, isMobile, setOpenMobile]);
  const { permissions } = useOrg();
  const role = useAppRole();
  // The sidebar footer keeps the personal page; the rest of secondaryNav is reached from pages and search.
  const footer = React.useMemo(() => secondaryNav.filter((i) => i.href === routes.account), []);
  const inVoice = isVoicePath(pathname);
  const inKnowledge = isKnowledgePath(pathname);
  const inPlatform = inVoice || inKnowledge;
  // Locked organization (no usable subscription): only the pages that still open are listed.
  const { data: caps } = usePlanCapabilities();
  const { locked } = useDashboardLock();
  const navMode = locked ? "locked" : inKnowledge ? "knowledge" : inVoice ? "voice" : "home";
  const sections = React.useMemo(() => locked
    ? [{ id: "subscription", label: "Subscription", items: [upgradeItem, ...visibleNav(permissions, role, dashboardNav).flatMap((s) => s.items).filter((i) => isAllowedWhileLocked(i.href))] }]
    : visibleNav(permissions, role, inKnowledge
      ? [{ id: "knowledge", label: "Knowledge Intelligence", items: knowledgeNav }]
      : inVoice ? voiceNav : homeSections), [locked, permissions, role, inKnowledge, inVoice]);
  // Collapsible section state: auto-expand whichever section contains the active route without unmounting triggers.
  const activeSectionId = React.useMemo(
    () => sections.find((s) => s.items.some((item) => isNavItemActive(item, pathname)))?.id,
    [sections, pathname],
  );
  const [closedSections, setClosedSections] = React.useState<Record<string, boolean>>({});
  React.useEffect(() => {
    if (!activeSectionId) return;
    setClosedSections((prev) => (prev[activeSectionId] ? { ...prev, [activeSectionId]: false } : prev));
  }, [activeSectionId]);
  const toggleSection = React.useCallback((id: string) => {
    setClosedSections((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);
  const back: NavItem = React.useMemo(() => ({ label: "Back to Dashboard", href: routes.dashboard, icon: "ArrowLeft", exact: true }), []);

  return (
    <Sidebar label="Dashboard navigation">
      <SidebarHeader className={isMobile ? "pr-14" : undefined}>
        <Link href={routes.dashboard} aria-label={`${branding.name} dashboard`} className="shrink-0 whitespace-nowrap rounded-lg transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-sidebar-ring/40">
          <Logo size="sm" showWordmark={!collapsed || isMobile} />
          {(!collapsed || isMobile) && <span className="mt-1 block text-xs text-muted-foreground transition-opacity duration-200">{branding.platform}</span>}
        </Link>
      </SidebarHeader>
      <SidebarContent>
        {isMobile && (
          <div className="flex shrink-0 flex-col items-start pb-2">
            <OrganizationSwitcher />
            <WorkspaceSwitcher />
            {compact && (
              <div className="flex items-center gap-2">
                <AppsLauncher />
                <HelpMenu />
              </div>
            )}
          </div>
        )}
        <div key={navMode} className="flex flex-col gap-1 motion-safe:animate-nav-enter">
          {inPlatform && !locked && (
            <SidebarGroup>
              <SidebarMenu>
                <NavLink item={back} active={isNavItemActive(back, pathname)} router={router} caps={caps} />
              </SidebarMenu>
            </SidebarGroup>
          )}
          {sections.map((section, index) => {
            const collapsible = sections.length > 1 && index > 0;
            const open = !collapsible || !closedSections[section.id];
            return (
              <SidebarCollapsibleGroup
                key={section.id}
                label={section.label}
                open={open}
                collapsible={collapsible}
                onToggle={() => toggleSection(section.id)}
              >
                <SidebarMenu>
                  {section.items.map((item) => (
                    <NavLink key={item.href} item={item} active={isNavItemActive(item, pathname)} router={router} caps={caps} />
                  ))}
                </SidebarMenu>
              </SidebarCollapsibleGroup>
            );
          })}
        </div>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          {footer.map((item) => (
            <NavLink key={item.href} item={item} active={isNavItemActive(item, pathname)} router={router} caps={caps} />
          ))}
          <LogoutItem />
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
});
