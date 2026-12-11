import type { Metadata } from "next";
import { ModulePlaceholder } from "@/foundation/shared";

export const metadata: Metadata = { title: "Audit Logs" };

export default function Page() {
  return <ModulePlaceholder title="Audit Logs" description="Every change to your data, with before and after values." permission="audit:read" />;
}
