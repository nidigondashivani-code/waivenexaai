import type { Metadata } from "next";
import { Suspense } from "react";
import { DeveloperPage } from "@/foundation/developer";

export const metadata: Metadata = { title: "Developer" };

export default function Page() {
  return (
    <Suspense>
      <DeveloperPage />
    </Suspense>
  );
}
