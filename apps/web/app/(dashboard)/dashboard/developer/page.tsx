import type { Metadata } from "next";
import { ModulePlaceholder } from "@/foundation/shared";

export const metadata: Metadata = { title: "Developer" };

export default function Page() {
  return <ModulePlaceholder title="Developer" description="API docs, SDKs, OAuth apps, tokens and logs." permission="developer:access" />;
}
