import type { Metadata } from "next";
import { ModulePlaceholder } from "@/foundation/shared";

export const metadata: Metadata = { title: "Security" };

export default function Page() {
  return <ModulePlaceholder title="Security" description="2FA, password policy, sessions, IP rules and SSO." permission="security:read" />;
}
