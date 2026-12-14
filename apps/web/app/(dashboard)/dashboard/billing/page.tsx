import type { Metadata } from "next";
import { Suspense } from "react";
import { BillingPage } from "@/foundation/billing";

export const metadata: Metadata = { title: "Billing" };

export default function Page() {
  return (
    <Suspense>
      <BillingPage />
    </Suspense>
  );
}
