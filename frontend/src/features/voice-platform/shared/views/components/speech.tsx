import { branding } from "@/config/branding";
import * as React from "react";
import { Button, Spinner, Textarea, cn } from "@wavenexa/ui";
import { Info, Play, Square } from "lucide-react";
import { useSpeak } from "@/features/voice-platform/shared/services/hooks/use-voice-player";
import type { SpeechRequest } from "@/features/voice-platform/shared/models/types";
import { Waveform } from "./visuals";

/**
 * Play/stop button for a voice or profile preview. Works in demo mode too (browser speech).
 * `id` must be unique on the page (it identifies the playing preview).
 */
export function PreviewButton({
  id,
  request,
  label = "Preview",
  size = "sm",
  variant = "outline",
  iconOnly,
  className,
}: {
  id: string;
  request: SpeechRequest & { agentId?: string };
  label?: string;
  size?: "xs" | "sm" | "md" | "icon-sm" | "icon";
  variant?: "outline" | "soft" | "ghost" | "primary";
  iconOnly?: boolean;
  className?: string;
}) {
  const { speak, isLoading, isPlaying } = useSpeak();
  const loading = isLoading(id);
  const playing = isPlaying(id);
  const icon = loading ? <Spinner className="size-3.5" /> : playing ? <Square className="size-3.5 fill-current" /> : <Play className="size-3.5 fill-current" />;
  return (
    <Button
      type="button"
      size={iconOnly ? (size === "md" ? "icon" : "icon-sm") : size}
      variant={variant}
      onClick={(e) => {
        e.stopPropagation();
        void speak(id, request);
      }}
      aria-label={iconOnly ? `${playing ? "Stop" : "Play"} ${label.toLowerCase()}` : undefined}
      aria-pressed={playing}
      className={cn(playing && "text-primary", className)}
    >
      {playing && !iconOnly ? <Waveform active className="text-primary" /> : icon}
      {!iconOnly && <span>{playing ? "Stop" : label}</span>}
    </Button>
  );
}

/**
 * Text box + Speak button: try any text with a voice, profile or settings. Shows why audio is
 * simulated when the provider is in demo mode.
 */
export function SpeechTester({
  id,
  request,
  defaultText = `Hello! Thanks for calling ${branding.name}. How can I help you today?`,
  className,
  rows = 3,
}: {
  id: string;
  request: Omit<SpeechRequest, "text"> & { agentId?: string };
  defaultText?: string;
  className?: string;
  rows?: number;
}) {
  const [text, setText] = React.useState(defaultText);
  const { speak, isLoading, isPlaying, note, last } = useSpeak();
  const playing = isPlaying(id);
  const disabled = !text.trim() || (!request.voiceId && !request.profileId);
  return (
    <div className={cn("grid gap-2", className)}>
      <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={rows} maxLength={2500} aria-label="Text to speak" placeholder="Type something to hear it…" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground tabular-nums">{text.length.toLocaleString()} / 2,500 characters</span>
        <Button type="button" size="sm" onClick={() => void speak(id, { ...request, text })} disabled={disabled} aria-pressed={playing}>
          {isLoading(id) ? <Spinner className="size-3.5" /> : playing ? <Waveform active /> : <Play className="size-3.5 fill-current" />}
          {playing ? "Stop" : "Speak"}
        </Button>
      </div>
      {note && last && (
        <p className="flex items-start gap-1.5 rounded-lg bg-info/8 px-2.5 py-2 text-xs text-info-700 dark:text-info">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden />
          {note}
        </p>
      )}
    </div>
  );
}
