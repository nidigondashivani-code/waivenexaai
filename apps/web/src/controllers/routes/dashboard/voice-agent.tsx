import * as React from "react";
import { PageSkeleton } from "@/shared/views/components/lazy";
import { useParams } from "@/shared/controllers/router";
import { AgentBuilderPage } from "@/modules/voice-platform/agents";

/** `/dashboard/voice/agents/:agentId`. Keyed by the id, so opening another agent starts a fresh builder. */
export default function VoiceAgentRoute() {
  const { agentId = "" } = useParams<{ agentId: string }>();
  return (
    <React.Suspense fallback={<PageSkeleton />}>
      <AgentBuilderPage key={agentId} agentId={agentId} />
    </React.Suspense>
  );
}
