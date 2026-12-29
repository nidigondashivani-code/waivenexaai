import * as React from "react";
import { Button } from "@wavenexa/ui";
import { Pause, Play, RotateCcw, Scissors, ZoomIn, ZoomOut } from "lucide-react";
import { formatDuration } from "@/features/voice-platform/shared/services/utils/format";

interface WaveformPlayerProps {
  peaks: number[];
  duration: number;
  position: number;
  running: boolean;
  fileName: string | null;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (sec: number) => void;
  onReplay: () => void;
  trimStart: number;
  trimEnd: number;
  onTrimChange: (start: number, end: number) => void;
}

export function WaveformPlayer({
  peaks,
  duration,
  position,
  running,
  fileName,
  onPlay,
  onPause,
  onSeek,
  onReplay,
  trimStart,
  trimEnd,
  onTrimChange,
}: WaveformPlayerProps) {
  const [zoom, setZoom] = React.useState(1);
  const containerRef = React.useRef<HTMLDivElement>(null);

  const safeDuration = Math.max(0.1, duration);
  const progress = Math.max(0, Math.min(1, position / safeDuration));
  const trimStartRatio = Math.max(0, Math.min(1, trimStart / safeDuration));
  const trimEndRatio = Math.max(trimStartRatio, Math.min(1, (trimEnd > 0 ? trimEnd : safeDuration) / safeDuration));

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(ratio * safeDuration);
  };

  return (
    <div className="grid gap-3 rounded-xl border border-border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="icon"
            variant={running ? "soft" : "primary"}
            aria-label={running ? "Pause" : "Play"}
            onClick={running ? onPause : onPlay}
          >
            {running ? <Pause className="size-4 fill-current" /> : <Play className="size-4 fill-current" />}
          </Button>
          <Button type="button" size="icon" variant="outline" aria-label="Replay" onClick={onReplay}>
            <RotateCcw className="size-4" />
          </Button>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-foreground">{fileName ?? "Recorded Audio"}</p>
            <p className="text-[11px] tabular-nums text-muted-foreground">
              {formatDuration(position)} / {formatDuration(duration)}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Zoom out"
            disabled={zoom <= 1}
            onClick={() => setZoom((z) => Math.max(1, z - 0.5))}
          >
            <ZoomOut className="size-3.5" />
          </Button>
          <span className="min-w-8 text-center text-[11px] font-medium tabular-nums text-muted-foreground">{zoom}x</span>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Zoom in"
            disabled={zoom >= 4}
            onClick={() => setZoom((z) => Math.min(4, z + 0.5))}
          >
            <ZoomIn className="size-3.5" />
          </Button>
        </div>
      </div>

      <div ref={containerRef} className="overflow-x-auto rounded-lg border border-border bg-background p-2">
        <div
          role="slider"
          tabIndex={0}
          aria-label="Interactive audio waveform"
          aria-valuemin={0}
          aria-valuemax={Math.round(safeDuration)}
          aria-valuenow={Math.round(position)}
          onClick={handleClick}
          className="relative flex h-20 cursor-pointer items-center gap-[2px] select-none"
          style={{ width: `${zoom * 100}%` }}
        >
          {/* Trim selection highlight */}
          <div
            className="pointer-events-none absolute inset-y-0 rounded bg-primary/10 border-x border-primary/50"
            style={{
              left: `${trimStartRatio * 100}%`,
              width: `${Math.max(2, (trimEndRatio - trimStartRatio) * 100)}%`,
            }}
          />
          {peaks.map((pk, idx) => {
            const barRatio = idx / Math.max(1, peaks.length - 1);
            const played = barRatio <= progress;
            return (
              <span
                key={idx}
                className={`relative z-10 flex-1 rounded-full transition-colors ${played ? "bg-primary" : "bg-muted-foreground/35"}`}
                style={{ height: `${Math.max(10, pk * 100)}%` }}
              />
            );
          })}
          {/* Playhead */}
          <div
            className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-destructive"
            style={{ left: `${progress * 100}%` }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1 font-medium text-foreground">
          <Scissors className="size-3.5 text-primary" aria-hidden />
          Trim:
        </span>
        <label className="flex items-center gap-1.5">
          Start ({formatDuration(trimStart)})
          <input
            type="range"
            min={0}
            max={Math.max(0.1, safeDuration - 0.2)}
            step={0.1}
            value={trimStart}
            onChange={(e) => {
              const next = Math.min(Number(e.target.value), (trimEnd || safeDuration) - 0.2);
              onTrimChange(Math.max(0, next), trimEnd || safeDuration);
            }}
            className="w-24 accent-primary"
          />
        </label>
        <label className="flex items-center gap-1.5">
          End ({formatDuration(trimEnd || safeDuration)})
          <input
            type="range"
            min={0.2}
            max={safeDuration}
            step={0.1}
            value={trimEnd || safeDuration}
            onChange={(e) => {
              const next = Math.max(Number(e.target.value), trimStart + 0.2);
              onTrimChange(trimStart, Math.min(safeDuration, next));
            }}
            className="w-24 accent-primary"
          />
        </label>
      </div>
    </div>
  );
}
