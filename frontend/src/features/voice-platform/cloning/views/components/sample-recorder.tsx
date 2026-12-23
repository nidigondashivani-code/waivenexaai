import * as React from "react";
import { Alert, Button, cn } from "@wavenexa/ui";
import { Mic, Square } from "lucide-react";
import { formatDuration } from "@/features/voice-platform/shared/services/utils/format";
import { VoiceReadingScript } from "@/features/voice-platform/shared/views/components/reading-script";
import { CLONE_LIMITS } from "@/features/voice-platform/cloning/models/constants";

type RecorderState = "idle" | "requesting" | "recording" | "unsupported" | "denied" | "error";

const MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];

function pickMime(): string | undefined {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") return undefined;
  return MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m));
}

const supported = () => typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

/**
 * Records a sample from the microphone with MediaRecorder: live input level (Web Audio
 * AnalyserNode), mm:ss timer and stop → `onRecorded(file, seconds)`. Releases the microphone and the
 * audio context when stopped or unmounted.
 */
export function SampleRecorder({ onRecorded, index }: { onRecorded: (file: File, durationSec: number) => void; index: number }) {
  const [state, setState] = React.useState<RecorderState>(() => (supported() ? "idle" : "unsupported"));
  const [elapsed, setElapsed] = React.useState(0);
  const [level, setLevel] = React.useState(0);
  const res = React.useRef<{ stream?: MediaStream; recorder?: MediaRecorder; ctx?: AudioContext; raf?: number; timer?: number; startedAt?: number; chunks: Blob[] }>({ chunks: [] });
  const onRecordedRef = React.useRef(onRecorded);
  onRecordedRef.current = onRecorded;

  const release = React.useCallback(() => {
    const r = res.current;
    if (r.raf) cancelAnimationFrame(r.raf);
    if (r.timer) window.clearInterval(r.timer);
    r.stream?.getTracks().forEach((t) => t.stop());
    void r.ctx?.close().catch(() => undefined);
    res.current = { chunks: [] };
    setLevel(0);
  }, []);

  React.useEffect(
    () => () => {
      const r = res.current;
      if (r.recorder && r.recorder.state !== "inactive") {
        r.recorder.ondataavailable = null;
        r.recorder.onstop = null;
        r.recorder.stop();
      }
      release();
    },
    [release],
  );

  const start = async () => {
    if (!supported()) return setState("unsupported");
    setState("requesting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true } });
    } catch (e) {
      const name = (e as DOMException)?.name;
      setState(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "error");
      return;
    }
    const mimeType = pickMime();
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      setState("unsupported");
      return;
    }
    const r = res.current;
    r.stream = stream;
    r.recorder = recorder;
    r.chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size) r.chunks.push(e.data);
    };
    recorder.onstop = () => {
      const seconds = (performance.now() - (r.startedAt ?? performance.now())) / 1000;
      const type = (recorder.mimeType || mimeType || "audio/webm").split(";")[0]!;
      const ext = type.includes("ogg") ? "ogg" : type.includes("mp4") ? "m4a" : "webm";
      const blob = new Blob(r.chunks, { type });
      release();
      setState("idle");
      setElapsed(0);
      if (blob.size > 0 && seconds >= 1) onRecordedRef.current(new File([blob], `recording-${index}.${ext}`, { type }), Math.round(seconds * 10) / 10);
    };

    // Live input level.
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        const ctx = new Ctx();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        const tick = () => {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (const v of data) sum += ((v - 128) / 128) ** 2;
          setLevel(Math.min(1, Math.sqrt(sum / data.length) * 3.2));
          r.raf = requestAnimationFrame(tick);
        };
        r.ctx = ctx;
        tick();
      }
    } catch {
      /* the level meter is optional */
    }

    r.startedAt = performance.now();
    r.timer = window.setInterval(() => {
      const s = (performance.now() - (r.startedAt ?? 0)) / 1000;
      setElapsed(s);
      if (s >= CLONE_LIMITS.maxRecordingSeconds && recorder.state === "recording") recorder.stop();
    }, 250);
    recorder.start(1000);
    setState("recording");
  };

  const stop = () => {
    const rec = res.current.recorder;
    if (rec && rec.state !== "inactive") rec.stop();
  };

  const recording = state === "recording";
  const bars = 24;

  return (
    <div className="grid gap-4">
      {state === "unsupported" && (
        <Alert variant="warning" title="Recording isn't available in this browser">
          Your browser doesn't support microphone recording. Upload audio files instead, or use a recent version of Chrome, Edge, Firefox or Safari.
        </Alert>
      )}
      {state === "denied" && (
        <Alert variant="warning" title="Microphone access is blocked">
          Allow microphone access for this site in your browser&apos;s address bar, then try again. You can also upload recordings instead.
        </Alert>
      )}
      {state === "error" && (
        <Alert variant="destructive" title="No microphone found">
          We couldn&apos;t start a microphone. Check that one is connected and not in use by another app.
        </Alert>
      )}
      <VoiceReadingScript />
      <div className={cn("flex flex-col items-center gap-4 rounded-2xl border px-4 py-6 text-center transition-colors", recording ? "border-destructive/40 bg-destructive/5" : "border-border bg-muted/30")}>
        <div className="flex h-12 w-full max-w-xs items-center justify-center gap-[3px]" aria-hidden>
          {Array.from({ length: bars }, (_, i) => {
            const shape = 0.35 + 0.65 * Math.sin(((i + 1) / (bars + 1)) * Math.PI);
            const h = recording ? Math.max(0.08, level * shape) : 0.08;
            return <span key={i} className={cn("w-1.5 rounded-full transition-[height] duration-75", recording ? "bg-destructive" : "bg-muted-foreground/30")} style={{ height: `${h * 100}%` }} />;
          })}
        </div>
        <div className="font-mono text-3xl font-bold tabular-nums" aria-live="off">
          {formatDuration(elapsed)}
        </div>
        <p className="sr-only" role="status" aria-live="polite">
          {recording ? "Recording" : state === "requesting" ? "Waiting for microphone permission" : ""}
        </p>
        {recording ? (
          <Button type="button" variant="destructive" onClick={stop} leftIcon={<Square className="fill-current" />}>
            Stop recording
          </Button>
        ) : (
          <Button type="button" onClick={start} loading={state === "requesting"} disabled={state === "unsupported"} leftIcon={<Mic />}>
            {state === "requesting" ? "Waiting for microphone…" : "Start recording"}
          </Button>
        )}
        <p className="max-w-sm text-xs text-muted-foreground">
          Read naturally for 1–3 minutes in a quiet room, one speaker only. Each recording is added as a sample (up to {CLONE_LIMITS.maxRecordingSeconds / 60} minutes).
        </p>
      </div>
    </div>
  );
}
