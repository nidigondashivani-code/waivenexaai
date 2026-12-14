import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { StoragePage } from "@/foundation/storage";

export const metadata: Metadata = { title: "Storage" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StoragePage />
    </Suspense>
  );
}
