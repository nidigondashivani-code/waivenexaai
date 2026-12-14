import type { Metadata } from "next";
import { Suspense } from "react";
import { ConversationsPage } from "@/modules/voice-platform/conversation";

export const metadata: Metadata = { title: "Conversations" };

export default function Page() {
  return (
    <Suspense>
      <ConversationsPage />
    </Suspense>
  );
}
