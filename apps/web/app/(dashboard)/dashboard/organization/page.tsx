import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { OrganizationPage } from "@/foundation/organization";

export const metadata: Metadata = { title: "Organization" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OrganizationPage />
    </Suspense>
  );
}
