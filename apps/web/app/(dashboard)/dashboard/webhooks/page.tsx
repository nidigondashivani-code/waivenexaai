import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { WebhooksPage } from "@/foundation/webhooks";

export const metadata: Metadata = { title: "Webhooks" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <WebhooksPage />
    </Suspense>
  );
}
