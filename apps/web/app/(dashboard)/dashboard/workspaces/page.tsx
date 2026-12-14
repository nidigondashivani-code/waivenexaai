import type { Metadata } from "next";
import { Suspense } from "react";
import { WorkspacesPage } from "@/foundation/workspace";

export const metadata: Metadata = { title: "Workspaces" };

export default function Page() {
  return (
    <Suspense>
      <WorkspacesPage />
    </Suspense>
  );
}
