import type { Metadata } from "next";
import { Suspense } from "react";
import { ApiKeysPage } from "@/foundation/apikeys";

export const metadata: Metadata = { title: "API Keys" };

export default function Page() {
  return (
    <Suspense>
      <ApiKeysPage />
    </Suspense>
  );
}
