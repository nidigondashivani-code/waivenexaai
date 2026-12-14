import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { BillingPage } from "@/foundation/billing";

export const metadata: Metadata = { title: "Billing" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BillingPage />
    </Suspense>
  );
}
