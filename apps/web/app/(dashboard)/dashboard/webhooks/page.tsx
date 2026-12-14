import type { Metadata } from "next";
import { Suspense } from "react";
import { WebhooksPage } from "@/foundation/webhooks";

export const metadata: Metadata = { title: "Webhooks" };

export default function Page() {
  return (
    <Suspense>
      <WebhooksPage />
    </Suspense>
  );
}
