import { RecoveryBoundary } from "@/shared/views/components/recovery";
import { SupportLauncher } from "@/features/support/SupportLauncher";
import { resolveAppRole } from "@/services/auth/roles";
import { Logo } from "@/components/branding/Logo";
import * as React from "react";
import { usePathname, useRouter } from "@/shared/controllers/router";
import { useBreakpoint, MotionFeatures, SidebarInset, SidebarProvider, Skeleton, Spinner, TooltipProvider } from "@wavenexa/ui";
import { routes } from "@/config/routes";
import { useRequireAuth } from "@/controllers/providers/auth-provider";
import { ConfirmProvider } from "@/shared/views/components/confirm-dialog";
import { AppSidebar } from "./app-sidebar";
import { OrganizationProvider } from "@/services/contexts/organization-context";
import { DashboardTopbar } from "./topbar";
import { WorkspaceProvider } from "@/services/contexts/workspace-context";

import { dashboardPermission } from "@/config/navigation";
import { useOrg } from "@/shared/services/hooks/use-organization";
import { ErrorState, PageSkeleton } from "@/shared/views/components/states";
import { isAllowedWhileLocked } from "@/config/routes";
import { useSubscriptionGate } from "./subscription-gate";

const COLLAPSED_KEY = "wn_sidebar_collapsed";

/** Placeholder with the shell's proportions while the session is confirmed (no layout jump). */
function ShellSkeleton() {
  return (
    <div className="flex min-h-svh" aria-busy="true">
      <div className="hidden w-64 shrink-0 flex-col gap-3 border-r border-border bg-sidebar p-4 md:flex">
        <Logo size="sm" />
        <Skeleton className="mt-4 h-12 rounded-xl" />
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-8" />
        ))}
      </div>
      <div className="grid flex-1 place-items-center">
        <Spinner size="lg" className="text-primary" aria-label="Loading your workspace" />
      </div>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const tablet = !useBreakpoint("lg");
  const [tabletCollapsed, setTabletCollapsed] = React.useState(true);
  const pathname = usePathname();
  const required = dashboardPermission(pathname);
  const { permissions, organizationId } = useOrg();
  const blocked = required && !permissions.has(required);
  // Subscription lock: a locked organization is sent to the upgrade page. While the first answer is on
  // its way a restricted page waits; a failed or forbidden request opens the page (the API enforces the lock).
  const gate = useSubscriptionGate();
  const held = !!gate.redirectTo || (gate.checking && !isAllowedWhileLocked(pathname));
  const [collapsed, setCollapsed] = React.useState(() => localStorage.getItem(COLLAPSED_KEY) === "1");
  const onCollapsedChange = React.useCallback((value: boolean) => {
    if (tablet) return setTabletCollapsed(value);
    localStorage.setItem(COLLAPSED_KEY, value ? "1" : "0");
    setCollapsed(value);
  }, [tablet]);
  return (
    <SidebarProvider collapsed={tablet ? tabletCollapsed : collapsed} onCollapsedChange={onCollapsedChange}>
      <AppSidebar />
      <SidebarInset>
        <RecoveryBoundary><DashboardTopbar /></RecoveryBoundary>
        <main key={organizationId} id="main" className="min-w-0 flex-1 px-3 py-4 min-[375px]:px-4 sm:py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="@container/workspace mx-auto w-full min-w-0 max-w-7xl [overflow-wrap:anywhere]">{held ? <PageSkeleton /> : blocked ? <ErrorState error={{ status: 403 }} /> : <RecoveryBoundary key={pathname}><div className="motion-safe:animate-dashboard-enter">{children}</div></RecoveryBoundary>}</div>
        </main>
        {!blocked && <RecoveryBoundary><SupportLauncher scope="member" organizationId={organizationId} /></RecoveryBoundary>}
      </SidebarInset>
    </SidebarProvider>
  );
}

/**
 * Dashboard layout and its client-side guard. The route guard (src/shared/controllers/router/guards.ts) already keeps signed-out visitors
 * away using the session hint; this confirms the session with the API, signs out if it's gone
 * (sending the user to /login with this page as `next`), and sends accounts without an
 * organization to the setup wizard.
 */
export function DashboardShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { status, memberships, user, logout } = useRequireAuth();
  const accessible = React.useMemo(
    () => memberships.filter((membership) => resolveAppRole(user, membership.role) !== null),
    [memberships, user],
  );
  const needsOnboarding = status === "authenticated" && memberships.length === 0;

  React.useEffect(() => {
    if (needsOnboarding) router.replace(routes.onboarding);
  }, [needsOnboarding, router]);

  if (status !== "authenticated" || needsOnboarding) return <ShellSkeleton />;

  if (!accessible.length) {
    return (
      <main id="main" className="mx-auto flex min-h-svh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        <Logo />
        <h1 className="text-xl font-semibold">Dashboard access required</h1>
        <p>Ask your organization owner to assign you the Employee role.</p>
        <button className="font-semibold text-primary underline" onClick={() => void logout()}>Sign out</button>
      </main>
    );
  }

  return (
    <OrganizationProvider memberships={accessible}>
      <WorkspaceProvider>
        <MotionFeatures>
          <TooltipProvider>
            <ConfirmProvider>
              <Shell>{children}</Shell>
            </ConfirmProvider>
          </TooltipProvider>
        </MotionFeatures>
      </WorkspaceProvider>
    </OrganizationProvider>
  );
}
