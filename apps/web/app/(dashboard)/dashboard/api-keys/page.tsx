import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { ApiKeysPage } from "@/foundation/apikeys/components/api-keys-page";

export const metadata: Metadata = { title: "API Keys" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ApiKeysPage />
    </Suspense>
  );
}
