import type { Metadata } from "next";
import { Suspense } from "react";
import { AgentBuilderPage } from "@/modules/voice-platform/agents";

export const metadata: Metadata = { title: "Voice agent" };

export default async function Page({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = await params;
  return (
    <Suspense>
      <AgentBuilderPage agentId={agentId} />
    </Suspense>
  );
}
