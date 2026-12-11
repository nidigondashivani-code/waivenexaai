import type { Metadata } from "next";
import { ModulePlaceholder } from "@/foundation/shared";

export const metadata: Metadata = { title: "Roles" };

export default function Page() {
  return <ModulePlaceholder title="Roles" description="System and custom roles." permission="role:read" />;
}
