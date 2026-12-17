import * as React from "react";
import { PageSkeleton } from "@/components/lazy";
import { useParams } from "@/lib/router";
import { ConversationDetailPage } from "@/modules/voice-platform/conversation";

/** `/dashboard/voice/conversations/:conversationId`. */
export default function VoiceConversationRoute() {
  const { conversationId = "" } = useParams<{ conversationId: string }>();
  return (
    <React.Suspense fallback={<PageSkeleton />}>
      <ConversationDetailPage key={conversationId} conversationId={conversationId} />
    </React.Suspense>
  );
}
