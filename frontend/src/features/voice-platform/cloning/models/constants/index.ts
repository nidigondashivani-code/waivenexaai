/**
 * Voice cloning rules shared by the UI and the (mock) API: processing stages, sample limits and the
 * quality guidance. Plain data and pure functions, safe for tests and the mock backend.
 */
import type { CloneJobStatus } from "@/features/voice-platform/shared/models/types";

/** Stages a clone goes through while PROCESSING, in order. */
export const CLONE_STAGES = ["Uploading samples", "Analyzing audio", "Detecting language", "Training voice model", "Quality check"] as const;
export type CloneStage = (typeof CLONE_STAGES)[number];

/** Where each stage ends, as a fraction of the whole job (simulated processing). */
export const CLONE_STAGE_ENDS = [0.12, 0.32, 0.44, 0.84, 1] as const;

/** Simulated processing time of a clone (demo mode). */
export const CLONE_PROCESSING_MS = 25_000;

export const CLONE_LIMITS = {
  maxFileBytes: 10 * 1024 * 1024,
  maxTotalBytes: 25 * 1024 * 1024,
  maxFiles: 25,
  /** Below this the model cannot be trained. */
  minSeconds: 10,
  /** Below this the clone works but sounds less like the speaker. */
  recommendedSeconds: 30,
  idealMinSeconds: 60,
  idealMaxSeconds: 180,
  /** Longest single recording in the recorder. */
  maxRecordingSeconds: 300,
} as const;

export const CLONE_AUDIO_EXTENSIONS = ["mp3", "wav", "m4a", "webm", "ogg"] as const;
const AUDIO_MIME = new Set(["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave", "audio/mp4", "audio/m4a", "audio/x-m4a", "audio/aac", "audio/webm", "audio/ogg", "audio/opus"]);

/** mp3, wav, m4a, webm and ogg audio (by MIME type, or by extension when the browser gives none). */
export function isSupportedAudio(name: string, type: string): boolean {
  const mime = type.split(";")[0]!.trim().toLowerCase();
  if (mime) return AUDIO_MIME.has(mime);
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return (CLONE_AUDIO_EXTENSIONS as readonly string[]).includes(ext);
}

/** The audio accept list for file inputs. */
export const CLONE_AUDIO_ACCEPT = ".mp3,.wav,.m4a,.webm,.ogg,audio/mpeg,audio/wav,audio/mp4,audio/x-m4a,audio/webm,audio/ogg";

export type DurationLevel = "empty" | "too_short" | "short" | "good" | "ideal" | "long";

/** How much audio there is, relative to the guidance (1–3 minutes of clean speech). */
export function durationLevel(totalSec: number): DurationLevel {
  if (totalSec <= 0) return "empty";
  if (totalSec < CLONE_LIMITS.minSeconds) return "too_short";
  if (totalSec < CLONE_LIMITS.recommendedSeconds) return "short";
  if (totalSec < CLONE_LIMITS.idealMinSeconds) return "good";
  if (totalSec <= CLONE_LIMITS.idealMaxSeconds) return "ideal";
  return "long";
}

export const DURATION_HINTS: Record<DurationLevel, string> = {
  empty: "Add 1–3 minutes of clean speech from one speaker.",
  too_short: `At least ${CLONE_LIMITS.minSeconds} seconds of speech are needed to train a voice.`,
  short: "Add more audio: 30 seconds is the minimum for a convincing clone.",
  good: "Good start. 1–3 minutes gives the best similarity.",
  ideal: "Ideal amount of audio for an instant clone.",
  long: "More than 3 minutes doesn't improve instant clones; professional clones benefit from longer recordings.",
};

/**
 * Quality score (0–100) and notes from the samples: total speech duration matters most, then the
 * number of samples (variety). Used when a clone finishes processing.
 */
export function cloneQuality(totalSec: number, sampleCount: number, type: "instant" | "professional"): { score: number; notes: string[] } {
  const notes: string[] = [];
  let score: number;
  if (totalSec < CLONE_LIMITS.recommendedSeconds) {
    score = Math.round(35 + totalSec);
    notes.push("Add more audio: under 30 seconds of speech gives a rough likeness.");
  } else if (totalSec < CLONE_LIMITS.idealMinSeconds) {
    score = Math.round(70 + ((totalSec - 30) / 30) * 12);
    notes.push("Good start: 1–3 minutes of speech gives the best similarity.");
  } else if (totalSec <= CLONE_LIMITS.idealMaxSeconds) {
    score = 86 + Math.min(sampleCount, 4) * 2;
    notes.push("Ideal amount of audio.");
  } else {
    score = 88 + Math.min(sampleCount, 3);
    notes.push("More than 3 minutes doesn't improve instant clones.");
  }
  if (sampleCount === 1 && totalSec >= CLONE_LIMITS.recommendedSeconds) {
    score -= 2;
    notes.push("Several shorter samples in different tones widen the voice's range.");
  }
  if (type === "professional") notes.push("Professional clones are fine-tuned on the provider and improve with 30+ minutes of studio audio.");
  return { score: Math.max(5, Math.min(99, score)), notes };
}

export const CLONE_STATUS_LABEL: Record<CloneJobStatus, string> = { PROCESSING: "Processing", READY: "Ready", FAILED: "Failed" };

/** Stage index and progress (0–99) `elapsedMs` into simulated processing. */
export function processingAt(elapsedMs: number): { stageIndex: number; progress: number; done: boolean } {
  const f = Math.max(0, elapsedMs) / CLONE_PROCESSING_MS;
  if (f >= 1) return { stageIndex: CLONE_STAGES.length - 1, progress: 100, done: true };
  const stageIndex = CLONE_STAGE_ENDS.findIndex((end) => f < end);
  return { stageIndex: stageIndex < 0 ? CLONE_STAGES.length - 1 : stageIndex, progress: Math.min(99, Math.max(1, Math.round(f * 100))), done: false };
}
