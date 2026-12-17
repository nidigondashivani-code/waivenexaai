import * as React from "react";
import { Outlet } from "react-router";
import { PageSkeleton } from "@/shared/components/lazy";
import { VoicePlayerProvider } from "@/modules/voice-platform/shared/hooks/use-voice-player";

/** Voice Platform layout: one shared audio player for every voice screen. */
export default function VoiceLayout() {
  return (
    <VoicePlayerProvider>
      {/* Route-level Suspense fallback for Voice Platform screens. */}
      <React.Suspense fallback={<PageSkeleton label="Loading Voice Platform" />}>
        <Outlet />
      </React.Suspense>
    </VoicePlayerProvider>
  );
}
