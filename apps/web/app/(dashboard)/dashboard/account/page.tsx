import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountPage } from "@/foundation/account";

export const metadata: Metadata = { title: "My account" };

export default function Page() {
  return (
    <Suspense>
      <AccountPage />
    </Suspense>
  );
}
