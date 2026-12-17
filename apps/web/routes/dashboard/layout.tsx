import * as React from "react";
import { Outlet } from "react-router";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { PageSkeleton } from "@/components/lazy";

/** Dashboard layout: protected by the route guard (lib/router/guards.ts) and re-checked by <DashboardShell>. */
export default function DashboardLayout() {
  return (
    <DashboardShell>
      {/* Route-level Suspense fallback for every dashboard page while its code and data load. */}
      <React.Suspense fallback={<PageSkeleton />}>
        <Outlet />
      </React.Suspense>
    </DashboardShell>
  );
}
