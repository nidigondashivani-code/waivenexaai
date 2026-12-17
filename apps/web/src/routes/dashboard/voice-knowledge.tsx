import * as React from "react";
import { PageSkeleton } from "@/shared/components/lazy";
import { Link } from "@/shared/router";
import { VoiceKnowledgePage } from "@/modules/voice-platform/knowledge";

export default function VoiceKnowledgeRoute() {
  return (
    <React.Suspense fallback={<PageSkeleton />}>
      <div className="px-4 pt-4 sm:px-6">
        <Link href="/dashboard/knowledge" className="text-sm font-medium text-primary underline underline-offset-4">
          Open the Knowledge Platform
        </Link>
      </div>
      <VoiceKnowledgePage />
    </React.Suspense>
  );
}
