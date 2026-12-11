import type { Metadata } from "next";
import { ModulePlaceholder } from "@/foundation/shared";

export const metadata: Metadata = { title: "Webhooks" };

export default function Page() {
  return <ModulePlaceholder title="Webhooks" description="Endpoints that receive platform events." permission="webhook:read" />;
}
