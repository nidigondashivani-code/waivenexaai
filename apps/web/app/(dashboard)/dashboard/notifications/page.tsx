import type { Metadata } from "next";
import { Suspense } from "react";
import { NotificationsPage } from "@/foundation/notifications";

export const metadata: Metadata = { title: "Notifications" };

export default function Page() {
  return (
    <Suspense>
      <NotificationsPage />
    </Suspense>
  );
}
