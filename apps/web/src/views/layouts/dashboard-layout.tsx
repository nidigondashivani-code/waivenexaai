import * as React from "react";
import { Outlet } from "react-router";
import { DashboardShell } from "@/views/layouts/dashboard/dashboard-shell";
import { PageSkeleton } from "@/shared/views/components/lazy";

/** Dashboard layout: protected by the route guard (src/shared/controllers/router/guards.ts) and re-checked by <DashboardShell>. */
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
