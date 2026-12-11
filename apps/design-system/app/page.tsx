"use client";

import * as React from "react";
import {
  AppHeader,
  Avatar,
  Badge,
  BreadcrumbTrail,
  Button,
  Logo,
  SearchInput,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  ThemeToggle,
  PageHeader,
} from "@wavenexa/ui-components";
import {
  BarChart3,
  Bell,
  Box,
  CreditCard,
  Layers,
  LayoutGrid,
  MessageSquare,
  MousePointerClick,
  Navigation,
  Palette,
  PanelTop,
  Ruler,
  Shapes,
  SunMoon,
  Table2,
  TextCursorInput,
  Type,
  Wand2,
  Monitor,
  ChevronsUpDown,
} from "lucide-react";
import { BreakpointSection, ColorSection, MotionSection, ShadowSection, SpacingSection, TypographySection } from "./_showcase/foundations";
import {
  ButtonSection,
  CardSection,
  ChartSection,
  DialogSection,
  DropdownSection,
  IconSection,
  InputSection,
  NavigationSection,
  TableSection,
  ToastSection,
} from "./_showcase/components";
import { ThemeSection } from "./_showcase/theme-section";

const nav = [
  {
    group: "Foundations",
    items: [
      { id: "typography", label: "Typography", icon: Type },
      { id: "colors", label: "Color palette", icon: Palette },
      { id: "spacing", label: "Spacing & radius", icon: Ruler },
      { id: "shadows", label: "Shadows", icon: Layers },
      { id: "breakpoints", label: "Breakpoints", icon: Monitor },
      { id: "animations", label: "Animations", icon: Wand2 },
    ],
  },
  {
    group: "Components",
    items: [
      { id: "buttons", label: "Buttons", icon: MousePointerClick },
      { id: "inputs", label: "Inputs", icon: TextCursorInput },
      { id: "dropdowns", label: "Dropdowns", icon: ChevronsUpDown },
      { id: "tables", label: "Tables", icon: Table2 },
      { id: "cards", label: "Cards", icon: LayoutGrid },
      { id: "dialogs", label: "Dialogs", icon: PanelTop },
      { id: "toasts", label: "Toasts", icon: MessageSquare, badge: "7" },
      { id: "navigation", label: "Navigation", icon: Navigation },
      { id: "charts", label: "Charts", icon: BarChart3 },
      { id: "icons", label: "Icons", icon: Shapes },
    ],
  },
  { group: "Theming", items: [{ id: "theme", label: "Dark mode & theme", icon: SunMoon }] },
];

function useActiveSection(ids: string[]) {
  const [active, setActive] = React.useState(ids[0]);
  React.useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-80px 0px -65% 0px" },
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [ids]);
  return active;
}

export default function DesignSystemPage() {
  const ids = React.useMemo(() => nav.flatMap((g) => g.items.map((i) => i.id)), []);
  const active = useActiveSection(ids);
  const activeItem = nav.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group }))).find((i) => i.id === active);

  return (
    <SidebarProvider>
      <Sidebar>
        <SidebarHeader>
          <Logo size="sm" className="group-data-[collapsed=true]/sidebar:[&>span:last-child]:hidden" />
          <Badge size="sm" variant="outline" className="ml-auto font-mono group-data-[collapsed=true]/sidebar:hidden">
            v0.1
          </Badge>
        </SidebarHeader>
        <SidebarContent>
          {nav.map((group) => (
            <SidebarGroup key={group.group}>
              <SidebarGroupLabel>{group.group}</SidebarGroupLabel>
              <SidebarMenu>
                {group.items.map((item) => (
                  <SidebarMenuItem key={item.id}>
                    <SidebarMenuButton asChild active={active === item.id} tooltip={item.label}>
                      <a href={`#${item.id}`}>
                        <item.icon />
                        <span>{item.label}</span>
                        {"badge" in item && item.badge && <SidebarMenuBadge>{item.badge}</SidebarMenuBadge>}
                      </a>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroup>
          ))}
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenuButton tooltip="Design team">
            <Box />
            <span>@wavenexa/ui-components</span>
          </SidebarMenuButton>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset>
        <AppHeader
          start={
            <>
              <SidebarTrigger />
              <BreadcrumbTrail
                className="hidden sm:block"
                items={[{ label: "Design system", href: "#typography" }, { label: activeItem?.group ?? "" }, { label: activeItem?.label ?? "" }]}
              />
            </>
          }
          center={<SearchInput size="sm" placeholder="Search components…" shortcut={<span className="font-mono text-2xs">⌘K</span>} />}
          end={
            <>
              <Button size="icon-sm" variant="ghost" aria-label="Notifications" className="relative">
                <Bell />
                <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-destructive" />
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label="Billing">
                <CreditCard />
              </Button>
              <ThemeToggle />
              <Avatar name="Design Team" size="sm" className="ml-1" />
            </>
          }
        />
        <main className="container-app max-w-6xl py-8">
          <PageHeader
            className="border-b border-border pb-10"
            title={
              <>
                WaveNexa <span className="text-gradient">Design System</span>
              </>
            }
            description="Tokens, theme and reusable components for every WaveNexa AI surface. Built on shadcn/ui patterns with Tailwind CSS v4, Radix primitives and Framer Motion."
            actions={
              <>
                <Badge variant="soft" size="lg">
                  Tailwind v4
                </Badge>
                <Badge variant="soft" size="lg">
                  Radix UI
                </Badge>
                <Badge variant="soft" size="lg">
                  Framer Motion
                </Badge>
              </>
            }
          />
          <TypographySection />
          <ColorSection />
          <SpacingSection />
          <ShadowSection />
          <BreakpointSection />
          <MotionSection />
          <ButtonSection />
          <InputSection />
          <DropdownSection />
          <TableSection />
          <CardSection />
          <DialogSection />
          <ToastSection />
          <NavigationSection />
          <ChartSection />
          <IconSection />
          <ThemeSection />
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
