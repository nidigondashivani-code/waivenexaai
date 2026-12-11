import type { Metadata } from "next";
import { ModulePlaceholder } from "@/foundation/shared";

export const metadata: Metadata = { title: "API Keys" };

export default function Page() {
  return <ModulePlaceholder title="API Keys" description="Keys for server-to-server access, with scopes and usage." permission="apikey:read" />;
}
