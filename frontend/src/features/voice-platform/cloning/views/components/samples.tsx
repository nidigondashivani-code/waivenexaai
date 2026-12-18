import * as React from "react";
import { Button, cn, toast } from "@wavenexa/ui";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { FileAudio, Mic, Pause, Play, Trash2, UploadCloud } from "lucide-react";
import { formatBytes } from "@/shared/views/components/display";
import { formatDuration, formatDurationShort } from "@/features/voice-platform/shared/services/utils/format";
import { CLONE_AUDIO_ACCEPT, CLONE_LIMITS, DURATION_HINTS, durationLevel, isSupportedAudio, type DurationLevel } from "@/features/voice-platform/cloning/models/constants";
import type { SampleDraft } from "@/features/voice-platform/cloning/services/api";

/**
 * Duration of an audio file from an <audio> element's metadata. MediaRecorder WebM files often
 * report Infinity until the element seeks to the end, so that case seeks first.
 */
export function measureDuration(file: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    if (typeof document === "undefined") return resolve(null);
    const url = URL.createObjectURL(file);
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    let settled = false;
    const done = (v: number | null) => {
      if (settled) return;
      settled = true;
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(url);
      resolve(v !== null && Number.isFinite(v) && v > 0 ? v : null);
    };
    const timer = window.setTimeout(() => done(null), 8000);
    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration)) {
        window.clearTimeout(timer);
        done(audio.duration);
      } else {
        audio.ondurationchange = () => {
          if (Number.isFinite(audio.duration)) {
            window.clearTimeout(timer);
            done(audio.duration);
          }
        };
        audio.currentTime = 1e7;
      }
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      done(null);
    };
    audio.src = url;
  });
}

let seq = 0;
const draftId = () => `smp_${Date.now().toString(36)}_${(seq++).toString(36)}`;

/** Sample drafts of the create wizard: adds files (measuring them), removes, frees object URLs. */
export function useSampleDrafts() {
  const [samples, setSamples] = React.useState<SampleDraft[]>([]);
  const urls = React.useRef(new Set<string>());

  React.useEffect(() => {
    const set = urls.current;
    return () => {
      for (const u of set) URL.revokeObjectURL(u);
      set.clear();
    };
  }, []);

  const add = React.useCallback(async (files: File[], source: SampleDraft["source"], knownDuration?: number) => {
    const drafts = files.map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      return { id: draftId(), file, durationSec: knownDuration ?? null, source, url } satisfies SampleDraft;
    });
    setSamples((cur) => [...cur, ...drafts]);
    if (knownDuration !== undefined) return;
    const measured = await Promise.all(drafts.map((d) => measureDuration(d.file)));
    setSamples((cur) => cur.map((s) => {
      const i = drafts.findIndex((d) => d.id === s.id);
      return i < 0 ? s : { ...s, durationSec: measured[i] ?? null };
    }));
  }, []);

  const remove = React.useCallback((id: string) => {
    setSamples((cur) => {
      const s = cur.find((x) => x.id === id);
      if (s) {
        URL.revokeObjectURL(s.url);
        urls.current.delete(s.url);
      }
      return cur.filter((x) => x.id !== id);
    });
  }, []);

  const clear = React.useCallback(() => {
    for (const u of urls.current) URL.revokeObjectURL(u);
    urls.current.clear();
    setSamples([]);
  }, []);

  const totalSec = samples.reduce((s, x) => s + (x.durationSec ?? 0), 0);
  const totalBytes = samples.reduce((s, x) => s + x.file.size, 0);
  return { samples, add, remove, clear, totalSec, totalBytes };
}

/** Checks files against the limits before they're added (the API validates again). */
export function acceptableFiles(files: File[], existing: { count: number; bytes: number }): File[] {
  const ok: File[] = [];
  let bytes = existing.bytes;
  for (const f of files) {
    if (!isSupportedAudio(f.name, f.type)) {
      toast.error(`${f.name} isn't a supported audio file`, { description: "Use MP3, WAV, M4A, WebM or OGG." });
      continue;
    }
    if (f.size > CLONE_LIMITS.maxFileBytes) {
      toast.error(`${f.name} is too large`, { description: `Each sample can be up to ${formatBytes(CLONE_LIMITS.maxFileBytes)}.` });
      continue;
    }
    if (bytes + f.size > CLONE_LIMITS.maxTotalBytes) {
      toast.error("Samples are too large in total", { description: `Keep all samples under ${formatBytes(CLONE_LIMITS.maxTotalBytes)}.` });
      break;
    }
    if (existing.count + ok.length >= CLONE_LIMITS.maxFiles) {
      toast.error(`Use at most ${CLONE_LIMITS.maxFiles} samples`);
      break;
    }
    bytes += f.size;
    ok.push(f);
  }
  return ok;
}

/** Drag-and-drop area plus a file button (keyboard accessible). */
export function SampleDropzone({ onFiles, disabled }: { onFiles: (files: File[]) => void; disabled?: boolean }) {
  const input = React.useRef<HTMLInputElement>(null);
  const [over, setOver] = React.useState(false);
  const inputId = React.useId();
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (!disabled) onFiles(Array.from(e.dataTransfer.files));
      }}
      className={cn(
        "flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors",
        over ? "border-primary bg-primary/5" : "border-border bg-muted/30",
        disabled && "opacity-60",
      )}
    >
      <span className="grid size-12 place-items-center rounded-xl bg-primary-soft text-primary-soft-foreground">
        <UploadCloud className="size-5" aria-hidden />
      </span>
      <div className="space-y-1">
        <p className="text-sm font-semibold">Drag audio files here</p>
        <p className="text-xs text-muted-foreground">MP3, WAV, M4A, WebM or OGG · up to {formatBytes(CLONE_LIMITS.maxFileBytes)} each, {formatBytes(CLONE_LIMITS.maxTotalBytes)} in total</p>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()} disabled={disabled} leftIcon={<FileAudio />}>
        Choose files
      </Button>
      <input
        ref={input}
        id={inputId}
        type="file"
        accept={CLONE_AUDIO_ACCEPT}
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-label="Audio samples"
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
    </div>
  );
}

/** One sample with local playback. */
function SampleRow({ sample, onRemove }: { sample: SampleDraft; onRemove: () => void }) {
  const audio = React.useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = React.useState(false);
  const [pos, setPos] = React.useState(0);
  const dur = sample.durationSec ?? 0;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-surface p-2.5 pr-2">
      <Button
        type="button"
        size="icon-sm"
        variant={playing ? "soft" : "outline"}
        aria-label={`${playing ? "Pause" : "Play"} ${sample.file.name}`}
        onClick={() => {
          const a = audio.current;
          if (!a) return;
          if (a.paused) void a.play().catch(() => setPlaying(false));
          else a.pause();
        }}
      >
        {playing ? <Pause className="size-3.5 fill-current" /> : <Play className="size-3.5 fill-current" />}
      </Button>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          {sample.source === "recording" ? <Mic className="size-3.5 shrink-0 text-primary" aria-label="Recording" /> : <FileAudio className="size-3.5 shrink-0 text-muted-foreground" aria-label="Upload" />}
          <p className="truncate text-sm font-medium">{sample.file.name}</p>
        </div>
        <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: dur ? `${Math.min(100, (pos / dur) * 100)}%` : "0%" }} />
        </div>
        <p className="mt-1 text-xs text-muted-foreground tabular-nums">
          {sample.durationSec === null ? "Measuring…" : formatDuration(sample.durationSec)} · {formatBytes(sample.file.size)}
        </p>
      </div>
      <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${sample.file.name}`} onClick={onRemove}>
        <Trash2 className="size-4 text-muted-foreground" />
      </Button>
      <audio
        ref={audio}
        src={sample.url}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setPos(0);
        }}
        onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)}
        className="hidden"
      />
    </div>
  );
}

export function SampleList({ samples, onRemove }: { samples: SampleDraft[]; onRemove: (id: string) => void }) {
  const reduce = useReducedMotion();
  if (!samples.length) return null;
  return (
    <ul className="grid gap-2" aria-label="Audio samples">
      <AnimatePresence initial={false}>
        {samples.map((s) => (
          <motion.li key={s.id} layout={!reduce} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={reduce ? { opacity: 0 } : { opacity: 0, x: 16 }}>
            <SampleRow sample={s} onRemove={() => onRemove(s.id)} />
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}

const LEVEL_TONE: Record<DurationLevel, string> = {
  empty: "bg-muted-foreground/40",
  too_short: "bg-destructive",
  short: "bg-warning",
  good: "bg-info",
  ideal: "bg-success",
  long: "bg-success",
};

/** Total speech vs the 1–3 minute guidance, with the matching hint. */
export function DurationMeter({ totalSec, className }: { totalSec: number; className?: string }) {
  const level = durationLevel(totalSec);
  const scale = CLONE_LIMITS.idealMaxSeconds * 1.2;
  const pct = Math.min(100, (totalSec / scale) * 100);
  const mark = (s: number) => `${(s / scale) * 100}%`;
  return (
    <div className={cn("grid gap-2 rounded-xl border border-border bg-muted/30 p-3", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">Total speech</span>
        <span className="text-sm font-bold tabular-nums">{formatDurationShort(totalSec)}</span>
      </div>
      <div
        className="relative h-2.5 rounded-full bg-muted"
        role="meter"
        aria-label="Total speech duration"
        aria-valuemin={0}
        aria-valuemax={Math.round(scale)}
        aria-valuenow={Math.round(totalSec)}
        aria-valuetext={`${formatDurationShort(totalSec)}: ${DURATION_HINTS[level]}`}
      >
        <div className="absolute inset-y-0 rounded-full bg-success/15" style={{ left: mark(CLONE_LIMITS.idealMinSeconds), width: `calc(${mark(CLONE_LIMITS.idealMaxSeconds)} - ${mark(CLONE_LIMITS.idealMinSeconds)})` }} aria-hidden />
        <div className={cn("relative h-full rounded-full transition-[width] duration-500", LEVEL_TONE[level])} style={{ width: `${pct}%` }} />
      </div>
      <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums" aria-hidden>
        <span>0:00</span>
        <span>1:00 – 3:00 ideal</span>
        <span>{formatDuration(scale)}</span>
      </div>
      <p className={cn("text-xs", level === "too_short" ? "text-destructive" : level === "short" ? "text-warning-700 dark:text-warning" : "text-muted-foreground")}>{DURATION_HINTS[level]}</p>
    </div>
  );
}
