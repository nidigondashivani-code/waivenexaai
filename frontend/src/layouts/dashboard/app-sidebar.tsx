import { branding } from "@/config/branding";
import { Logo } from "@/components/branding/Logo";
import * as React from "react";
import { usePathname, useRouter, Link } from "@/shared/controllers/router";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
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

function NavLink({ item, pathname, router, caps }: { item: NavItem; pathname: string; router: AppRouter; caps: PlanCapabilities | null | undefined }) {
  const hover = React.useRef<number | undefined>(undefined);
  const cancel = React.useCallback(() => window.clearTimeout(hover.current), []);
  React.useEffect(() => cancel, [cancel, item.href]);
  const badge = lockedBadge(item.href, caps);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild active={isNavItemActive(item, pathname)} tooltip={badge ? `${item.label} (${badge} plan)` : item.label}>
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
}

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

export function AppSidebar() {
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
  const sections = locked
    ? [{ id: "subscription", label: "Subscription", items: [upgradeItem, ...visibleNav(permissions, role, dashboardNav).flatMap((s) => s.items).filter((i) => isAllowedWhileLocked(i.href))] }]
    : visibleNav(permissions, role, inKnowledge
      ? [{ id: "knowledge", label: "Knowledge Intelligence", items: knowledgeNav }]
      : inVoice ? voiceNav : homeSections);
  const back: NavItem = { label: "Back to Dashboard", href: routes.dashboard, icon: "ArrowLeft", exact: true };

  return (
    <Sidebar label="Dashboard navigation">
      <SidebarHeader className={isMobile ? "pr-14" : undefined}>
        <Link href={routes.dashboard} aria-label={`${branding.name} dashboard`} className="rounded-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-sidebar-ring/40">
          <Logo size="sm" showWordmark={!collapsed || isMobile} />
          {(!collapsed || isMobile) && <span className="mt-1 block text-xs text-muted-foreground">{branding.platform}</span>}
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
        {inPlatform && !locked && (
          <SidebarGroup>
            <SidebarMenu>
              <NavLink item={back} pathname={pathname} router={router} caps={caps} />
            </SidebarMenu>
          </SidebarGroup>
        )}
        {sections.map((section) => (
          <SidebarGroup key={section.id}>
            <SidebarGroupLabel>{section.label}</SidebarGroupLabel>
            <SidebarMenu>
              {section.items.map((item) => (
                <NavLink key={item.href} item={item} pathname={pathname} router={router} caps={caps} />
              ))}
            </SidebarMenu>
          </SidebarGroup>
        ))}

      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          {footer.map((item) => (
            <NavLink key={item.href} item={item} pathname={pathname} router={router} caps={caps} />
          ))}
          <LogoutItem />
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
