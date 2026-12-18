import * as React from "react";
import { PageSkeleton } from "@/shared/views/components/lazy";
import { useParams } from "@/shared/controllers/router";
import { ConversationDetailPage } from "@/features/voice-platform/conversation/views/components/conversation-detail";

/** `/dashboard/voice/conversations/:conversationId`. */
export default function VoiceConversationRoute() {
  const { conversationId = "" } = useParams<{ conversationId: string }>();
  return (
    <React.Suspense fallback={<PageSkeleton />}>
      <ConversationDetailPage key={conversationId} conversationId={conversationId} />
    </React.Suspense>
  );
}
