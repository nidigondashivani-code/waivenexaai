import type { Metadata } from "next";
import { ModulePlaceholder } from "@/foundation/shared";

export const metadata: Metadata = { title: "Teams" };

export default function Page() {
  return <ModulePlaceholder title="Teams" description="Cross-functional teams with a manager and members." permission="team:read" />;
}
