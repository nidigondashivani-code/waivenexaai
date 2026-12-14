"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Logo,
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
} from "@wavenexa/ui-components";
import { isNavItemActive, isVoicePath, secondaryNav, visibleNav, voiceNav, type NavItem } from "@/config/navigation";
import { routes } from "@/config/routes";
import { isKnowledgePath, knowledgeNav, knowledgePath } from "@/modules/knowledge-platform/shared/navigation";
import { SiteIcon } from "@/lib/icons";
import { useAuth } from "@/lib/auth/auth-provider";
import { useConfirm } from "@/foundation/shared/components/confirm-dialog";
import { useAppRole } from "@/foundation/shared/hooks/use-app-role";
import { useOrg } from "@/foundation/shared/hooks/use-organization";
import { OrganizationSwitcher } from "./header/switchers";

type AppRouter = ReturnType<typeof useRouter>;

function NavLink({ item, pathname, router }: { item: NavItem; pathname: string; router: AppRouter }) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild active={isNavItemActive(item, pathname)} tooltip={item.label}>
        <Link
          href={item.href}
          prefetch={false}
          onPointerEnter={() => router.prefetch(item.href)}
          onFocus={() => router.prefetch(item.href)}
        >
          <SiteIcon name={item.icon} />
          <span>{item.label}</span>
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
            title: "Log out of WaiveNexa?",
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

/** Sticky sidebar: brand and the foundation modules this member may open (filtered by permission and dashboard). */
export function AppSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { collapsed, isMobile } = useSidebar();
  const { permissions } = useOrg();
  const role = useAppRole();
  // The sidebar footer keeps the personal page; the rest of secondaryNav is reached from pages and search.
  const footer = React.useMemo(() => secondaryNav.filter((i) => i.href === routes.account), []);
  const inVoice = isVoicePath(pathname);
  const inKnowledge = isKnowledgePath(pathname);
  const inPlatform = inVoice || inKnowledge;
  const sections = visibleNav(permissions, role, inKnowledge
    ? [{ id: "knowledge", label: "Knowledge Platform", items: knowledgeNav }]
    : inVoice ? voiceNav : undefined);
  // Business platforms open from here and swap the sidebar to their own navigation.
  const apps: NavItem[] = inPlatform
    ? [{ label: "Back to Foundation", href: routes.dashboard, icon: "ArrowLeft", exact: true }]
    : [
      ...(permissions.has("voice:read") ? [{ label: "Voice Platform", href: routes.voice.root, icon: "AudioLines" as const }] : []),
      ...(permissions.has("knowledge:read") ? [{ label: "Knowledge Platform", href: knowledgePath, icon: "BookOpen" as const }] : []),
    ];

  return (
    <Sidebar label="Dashboard navigation">
      <SidebarHeader>
        <Link href={routes.dashboard} aria-label="WaiveNexa AI dashboard" className="rounded-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-sidebar-ring/40">
          <Logo size="sm" showWordmark={!collapsed || isMobile} />
        </Link>
      </SidebarHeader>
      {isMobile && (
        <div className="px-3 pb-2">
          <OrganizationSwitcher />
        </div>
      )}
      <SidebarContent>
        {inPlatform && apps.length > 0 && (
          <SidebarGroup>
            <SidebarMenu>
              {apps.map((item) => (
                <NavLink key={item.href} item={item} pathname={pathname} router={router} />
              ))}
            </SidebarMenu>
          </SidebarGroup>
        )}
        {sections.map((section) => (
          <SidebarGroup key={section.id}>
            <SidebarGroupLabel>{section.label}</SidebarGroupLabel>
            <SidebarMenu>
              {section.items.map((item) => (
                <NavLink key={item.href} item={item} pathname={pathname} router={router} />
              ))}
            </SidebarMenu>
          </SidebarGroup>
        ))}
        {!inPlatform && apps.length > 0 && (
          <SidebarGroup>
            <SidebarGroupLabel>Apps</SidebarGroupLabel>
            <SidebarMenu>
              {apps.map((item) => (
                <NavLink key={item.href} item={item} pathname={pathname} router={router} />
              ))}
            </SidebarMenu>
          </SidebarGroup>
        )}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          {footer.map((item) => (
            <NavLink key={item.href} item={item} pathname={pathname} router={router} />
          ))}
          <LogoutItem />
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
