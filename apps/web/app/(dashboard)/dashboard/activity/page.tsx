import type { Metadata } from "next";
import { ModulePlaceholder } from "@/foundation/shared";

export const metadata: Metadata = { title: "Activity Logs" };

export default function Page() {
  return <ModulePlaceholder title="Activity Logs" description="Logins, user actions and system changes." permission="activity:read" />;
}
