import type { Metadata } from "next";
import { Suspense } from "react";
import { OrganizationPage } from "@/foundation/organization";

export const metadata: Metadata = { title: "Organization" };

export default function Page() {
  return (
    <Suspense>
      <OrganizationPage />
    </Suspense>
  );
}
