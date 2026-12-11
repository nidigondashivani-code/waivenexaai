import type { Metadata } from "next";
import { ModulePlaceholder } from "@/foundation/shared";

export const metadata: Metadata = { title: "Workspaces" };

export default function Page() {
  return <ModulePlaceholder title="Workspaces" description="Workspaces, their members, status and preferences." permission="workspace:read" />;
}
