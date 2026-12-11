"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
import { isNavItemActive, secondaryNav, visibleNav, type NavItem } from "@/config/navigation";
import { routes } from "@/config/routes";
import { SiteIcon } from "@/lib/icons";
import { useOrg } from "@/foundation/shared/hooks/use-organization";
import { OrganizationSwitcher } from "./header/switchers";

function NavLink({ item, pathname }: { item: NavItem; pathname: string }) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild active={isNavItemActive(item, pathname)} tooltip={item.label}>
        <Link href={item.href}>
          <SiteIcon name={item.icon} />
          <span>{item.label}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/** Sticky sidebar: brand and the foundation modules this member may open (filtered by permission). */
export function AppSidebar() {
  const pathname = usePathname();
  const { collapsed, isMobile } = useSidebar();
  const { permissions } = useOrg();
  const footer = secondaryNav.filter((i) => !i.permission || permissions.has(i.permission));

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
        {visibleNav(permissions).map((section) => (
          <SidebarGroup key={section.id}>
            <SidebarGroupLabel>{section.label}</SidebarGroupLabel>
            <SidebarMenu>
              {section.items.map((item) => (
                <NavLink key={item.href} item={item} pathname={pathname} />
              ))}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          {footer.map((item) => (
            <NavLink key={item.href} item={item} pathname={pathname} />
          ))}
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
