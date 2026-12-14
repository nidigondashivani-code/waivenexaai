import { VoicePlayerProvider } from "@/modules/voice-platform/shared/hooks/use-voice-player";

/** Voice Platform layout: one shared audio player for every voice screen. */
export default function VoiceLayout({ children }: { children: React.ReactNode }) {
  return <VoicePlayerProvider>{children}</VoicePlayerProvider>;
}
