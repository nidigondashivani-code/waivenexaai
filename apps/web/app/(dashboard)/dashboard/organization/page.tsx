import type { Metadata } from "next";
import { ModulePlaceholder } from "@/foundation/shared";

export const metadata: Metadata = { title: "Organization" };

export default function Page() {
  return <ModulePlaceholder title="Organization" description="Profile, branding, business hours, localization and locations." permission="org:read" />;
}
