import type { Metadata } from "next";
import { ModulePlaceholder } from "@/foundation/shared";

export const metadata: Metadata = { title: "Users" };

export default function Page() {
  return <ModulePlaceholder title="Users" description="Invite, manage and organize the people in your organization." permission="member:read" />;
}
