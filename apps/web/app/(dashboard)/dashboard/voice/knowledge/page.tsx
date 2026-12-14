import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { VoiceKnowledgePage } from "@/modules/voice-platform/knowledge";

export const metadata: Metadata = { title: "Knowledge" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <div className="px-4 pt-4 sm:px-6">
        <Link href="/dashboard/knowledge" className="text-sm font-medium text-primary underline underline-offset-4">
          Open the Knowledge Platform
        </Link>
      </div>
      <VoiceKnowledgePage />
    </Suspense>
  );
}
