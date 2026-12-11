import type { Metadata } from "next";
import { ModulePlaceholder } from "@/foundation/shared";

export const metadata: Metadata = { title: "Permissions" };

export default function Page() {
  return <ModulePlaceholder title="Permissions" description="The permission catalog and role matrix." permission="role:read" />;
}
