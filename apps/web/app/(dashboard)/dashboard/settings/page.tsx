import type { Metadata } from "next";
import { ModulePlaceholder } from "@/foundation/shared";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return <ModulePlaceholder title="Settings" description="Organization, workspace, localization, notification and AI defaults." permission="settings:read" />;
}
