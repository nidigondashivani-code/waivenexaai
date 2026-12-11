import type { Metadata } from "next";
import { ModulePlaceholder } from "@/foundation/shared";

export const metadata: Metadata = { title: "Storage" };

export default function Page() {
  return <ModulePlaceholder title="Storage" description="Files, usage and quota." permission="storage:read" />;
}
