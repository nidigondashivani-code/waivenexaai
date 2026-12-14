import type { Metadata } from "next";
import { KnowledgePlatform } from "@/modules/knowledge-platform/knowledge-platform";

export const metadata: Metadata = { title: "Knowledge Platform" };

export default function Page() {
  return <KnowledgePlatform section="dashboard" />;
}
