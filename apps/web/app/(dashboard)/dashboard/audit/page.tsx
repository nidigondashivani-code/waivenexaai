import type { Metadata } from "next";
import { Suspense } from "react";
import { AuditPage } from "@/foundation/audit";

export const metadata: Metadata = { title: "Audit Logs" };

export default function Page() {
  return (
    <Suspense>
      <AuditPage />
    </Suspense>
  );
}
