import type { Metadata } from "next";
import { ModulePlaceholder } from "@/foundation/shared";

export const metadata: Metadata = { title: "Integrations" };

export default function Page() {
  return <ModulePlaceholder title="Integrations" description="Connect the tools your organization already uses." permission="integration:read" />;
}
