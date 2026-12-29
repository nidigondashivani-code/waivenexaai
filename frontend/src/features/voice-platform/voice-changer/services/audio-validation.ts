export interface ValidatedAudioMetadata {
  fileName: string;
  fileSize: number;
  mimeType: string;
  duration: number;
  sampleRate: number;
  channels: number;
  bitRate: number;
  rms: number;
  peak: number;
  noiseFloor: number;
  zeroCrossingRate: number;
  peaks: number[];
}

export interface AudioValidationResult {
  valid: boolean;
  error?: string;
  metadata?: ValidatedAudioMetadata;
}

const ALLOWED_EXTENSIONS = new Set(["mp3", "wav", "webm", "m4a"]);
const ALLOWED_MIMES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/webm",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/aac",
]);
const MAX_FILE_BYTES = 25 * 1024 * 1024;

export async function validateAndInspectAudio(file: File): Promise<AudioValidationResult> {
  if (!file || file.size === 0) {
    return { valid: false, error: "The selected audio file is empty." };
  }
  if (file.size > MAX_FILE_BYTES) {
    return { valid: false, error: "Audio file exceeds the 25 MB limit." };
  }
  const ext = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "";
  const mime = (file.type || "").toLowerCase().split(";")[0]!.trim();
  if (!ALLOWED_EXTENSIONS.has(ext) && !ALLOWED_MIMES.has(mime)) {
    return { valid: false, error: "Unsupported format. Please upload MP3, WAV, WEBM, or M4A." };
  }

  const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    return { valid: false, error: "Web Audio API is not supported in this browser." };
  }

  const ctx = new AudioCtx();
  try {
    const arr = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arr);
    const duration = decoded.duration;
    if (!Number.isFinite(duration) || duration < 0.2) {
      return { valid: false, error: "Audio duration must be at least 0.2 seconds." };
    }
    if (duration > 600) {
      return { valid: false, error: "Audio duration must be 10 minutes or less." };
    }
    const sampleRate = decoded.sampleRate;
    if (sampleRate < 8000 || sampleRate > 192000) {
      return { valid: false, error: `Unsupported sample rate (${sampleRate} Hz).` };
    }

    const ch = decoded.getChannelData(0);
    let sumSq = 0;
    let peak = 0;
    let zcrCount = 0;
    let minWindowRms = 1;
    const windowSize = Math.max(256, Math.floor(sampleRate * 0.05));
    for (let i = 0; i < ch.length; i += windowSize) {
      let wSq = 0;
      const end = Math.min(ch.length, i + windowSize);
      for (let j = i; j < end; j++) {
        const s = ch[j]!;
        const abs = Math.abs(s);
        if (abs > peak) peak = abs;
        sumSq += s * s;
        wSq += s * s;
        if (j > 0 && ((ch[j - 1]! >= 0 && s < 0) || (ch[j - 1]! < 0 && s >= 0))) zcrCount++;
      }
      const wRms = Math.sqrt(wSq / Math.max(1, end - i));
      if (wRms > 0.0005 && wRms < minWindowRms) minWindowRms = wRms;
    }

    const rms = Math.sqrt(sumSq / Math.max(1, ch.length));
    const bucketCount = 120;
    const step = Math.max(1, Math.floor(ch.length / bucketCount));
    const peaks: number[] = [];
    for (let i = 0; i < bucketCount; i++) {
      let maxVal = 0;
      const start = i * step;
      const end = Math.min(ch.length, start + step);
      for (let j = start; j < end; j++) {
        const a = Math.abs(ch[j]!);
        if (a > maxVal) maxVal = a;
      }
      peaks.push(Number(Math.min(1, maxVal).toFixed(3)));
    }

    return {
      valid: true,
      metadata: {
        fileName: file.name,
        fileSize: file.size,
        mimeType: mime || "audio/webm",
        duration,
        sampleRate,
        channels: decoded.numberOfChannels,
        bitRate: Math.round((file.size * 8) / duration),
        rms,
        peak,
        noiseFloor: minWindowRms < 1 ? minWindowRms : 0.02,
        zeroCrossingRate: zcrCount / Math.max(1, ch.length),
        peaks,
      },
    };
  } catch {
    return { valid: false, error: "Could not decode this audio file. Try MP3, WAV, WEBM, or M4A." };
  } finally {
    await ctx.close().catch(() => undefined);
  }
}
