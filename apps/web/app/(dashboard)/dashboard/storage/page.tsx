import type { Metadata } from "next";
import { Suspense } from "react";
import { StoragePage } from "@/foundation/storage";

export const metadata: Metadata = { title: "Storage" };

export default function Page() {
  return (
    <Suspense>
      <StoragePage />
    </Suspense>
  );
}
