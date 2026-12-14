import type { Metadata } from "next";
import { Suspense } from "react";
import { ConversationDetailPage } from "@/modules/voice-platform/conversation";

export const metadata: Metadata = { title: "Conversation" };

export default async function Page({ params }: { params: Promise<{ conversationId: string }> }) {
  const { conversationId } = await params;
  return (
    <Suspense>
      <ConversationDetailPage conversationId={conversationId} />
    </Suspense>
  );
}
