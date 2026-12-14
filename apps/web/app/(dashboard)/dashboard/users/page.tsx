import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { UsersPage } from "@/foundation/users";

export const metadata: Metadata = { title: "Users" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <UsersPage />
    </Suspense>
  );
}
