import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { DepartmentsPage } from "@/foundation/departments";

export const metadata: Metadata = { title: "Departments" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DepartmentsPage />
    </Suspense>
  );
}
