import type { Metadata } from "next";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";

export const metadata: Metadata = {
  title: { default: "Dashboard", template: "%s · WaveNexa AI" },
  robots: { index: false, follow: false },
};

/** Dashboard layout: protected by middleware.ts and re-checked client-side by <DashboardShell>. */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <DashboardShell>{children}</DashboardShell>;
}
