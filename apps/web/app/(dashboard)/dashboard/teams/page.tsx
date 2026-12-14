import type { Metadata } from "next";
import { Suspense } from "react";
import { TeamsPage } from "@/foundation/teams";

export const metadata: Metadata = { title: "Teams" };

export default function Page() {
  return (
    <Suspense>
      <TeamsPage />
    </Suspense>
  );
}
