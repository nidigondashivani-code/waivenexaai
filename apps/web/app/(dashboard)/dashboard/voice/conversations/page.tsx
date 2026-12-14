import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { ConversationsPage } from "@/modules/voice-platform/conversation";

export const metadata: Metadata = { title: "Conversations" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ConversationsPage />
    </Suspense>
  );
}
