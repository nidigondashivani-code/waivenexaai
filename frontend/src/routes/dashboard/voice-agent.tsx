import * as React from "react";
import { PageSkeleton } from "@/shared/views/components/lazy";
import { useParams } from "@/shared/controllers/router";
import { AgentBuilderPage } from "@/features/voice-platform/agents/views/components/agent-builder";

/** `/dashboard/voice/agents/:agentId`. Keyed by the id, so opening another agent starts a fresh builder. */
export default function VoiceAgentRoute() {
  const { agentId = "" } = useParams<{ agentId: string }>();
  return (
    <React.Suspense fallback={<PageSkeleton />}>
      <AgentBuilderPage key={agentId} agentId={agentId} />
    </React.Suspense>
  );
}
