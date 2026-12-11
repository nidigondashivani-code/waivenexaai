import type { Metadata } from "next";
import { ModulePlaceholder } from "@/foundation/shared";

export const metadata: Metadata = { title: "Notifications" };

export default function Page() {
  return <ModulePlaceholder title="Notifications" description="Your notifications and delivery preferences." permission="notification:read" />;
}
