import type { Metadata } from "next";
import { ModulePlaceholder } from "@/foundation/shared";

export const metadata: Metadata = { title: "Billing" };

export default function Page() {
  return <ModulePlaceholder title="Billing" description="Plan, invoices, payments and usage." permission="billing:read" />;
}
