/**
 * Local, real-time voice changer preview on the Web Audio API (framework-free).
 *
 *   source (mic | file) → input ─┬─ bypass ───────────────────────────────────────────┬→ analyser → monitor → speakers
 *                                └─ high-pass → low-pass → gate → pitch shifter → tone EQ
 *                                   → formant EQ → presence → compressor → make-up ──┘
 *
 * What is real and what is approximated (production transformation runs on the provider's
 * speech-to-speech, e.g. the ElevenLabs voice changer):
 * - Pitch: a granular delay-line pitch shifter (two modulated delay lines, cross-faded). Works on
 *   live input; adds a little "chorus" on large shifts.
 * - Speed: files only, via the media element's time-stretch (`preservesPitch`). Live input can't
 *   be sped up.
 * - Gender / age: pitch offsets plus shelving / peaking EQ that roughly moves the formant balance.
 * - Tone: shelving and peaking EQ presets.
 * - Noise reduction: high-pass + low-pass band limiting and a noise gate (RMS follower). For the
 *   microphone the browser's own noise suppression is turned on as well.
 * - Echo removal: the browser's echo cancellation on the microphone; files need the provider.
 * - Enhancement: compression, presence boost and make-up gain.
 * - Accent and emotion: not possible locally (they need speech-to-speech): label only.
 */
import type { VoiceChangerSettings } from "@/features/voice-platform/shared/models/types";
import { DEFAULT_CHANGER_SETTINGS } from "../models/constants";
import { AGE_SHIFT, GENDER_SHIFT, audioSupported, effectivePitch, micSupported, type EngineState } from "./preview";

export { effectivePitch, previewNotes, type EngineSource, type EngineState } from "./preview";

type Listener = (s: EngineState) => void;

const TONE_EQ: Record<VoiceChangerSettings["tone"], [low: number, mid: number, high: number]> = {
  neutral: [0, 0, 0],
  warm: [4, 1, -3],
  bright: [-2, 0, 5],
  deep: [6, -2, -2],
  soft: [0, -3, -5],
};

/** Longest delay swing (s); a one-octave shift up needs BUFFER_TIME. */
const MAX_DEPTH = 0.2;
const FADE_TIME = 0.05;
const BUFFER_TIME = 0.1;

/**
 * Granular pitch shifter: two delay lines whose delay time ramps (up or down) in a loop, each
 * cross-faded so the jump at the end of a ramp is silent. A ramping delay changes pitch by
 * (1 − slope of the delay time).
 */
class PitchShifter {
  readonly input: GainNode;
  readonly output: GainNode;
  private readonly sources: AudioBufferSourceNode[] = [];
  private readonly modDown: GainNode[];
  private readonly modUp: GainNode[];
  private readonly modDepth: GainNode[];
  private readonly dry: GainNode;
  private readonly wet: GainNode;

  constructor(private readonly ctx: AudioContext) {
    this.input = ctx.createGain();
    this.output = ctx.createGain();
    this.dry = ctx.createGain();
    this.wet = ctx.createGain();
    this.wet.gain.value = 0;
    this.input.connect(this.dry).connect(this.output);

    const down = this.rampBuffer(false);
    const up = this.rampBuffer(true);
    const fade = this.fadeBuffer();
    const loop = (buffer: AudioBuffer) => {
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      s.loop = true;
      this.sources.push(s);
      return s;
    };
    const mod1 = loop(down), mod2 = loop(down), mod3 = loop(up), mod4 = loop(up);
    this.modDown = [ctx.createGain(), ctx.createGain()];
    this.modUp = [ctx.createGain(), ctx.createGain()];
    this.modUp.forEach((g) => (g.gain.value = 0));
    mod1.connect(this.modDown[0]!);
    mod2.connect(this.modDown[1]!);
    mod3.connect(this.modUp[0]!);
    mod4.connect(this.modUp[1]!);
    this.modDepth = [ctx.createGain(), ctx.createGain()];
    this.modDown[0]!.connect(this.modDepth[0]!);
    this.modUp[0]!.connect(this.modDepth[0]!);
    this.modDown[1]!.connect(this.modDepth[1]!);
    this.modUp[1]!.connect(this.modDepth[1]!);
    const delay1 = ctx.createDelay(1);
    const delay2 = ctx.createDelay(1);
    this.modDepth[0]!.connect(delay1.delayTime);
    this.modDepth[1]!.connect(delay2.delayTime);
    const fade1 = loop(fade), fade2 = loop(fade);
    const mix1 = ctx.createGain(), mix2 = ctx.createGain();
    mix1.gain.value = 0;
    mix2.gain.value = 0;
    fade1.connect(mix1.gain);
    fade2.connect(mix2.gain);
    this.input.connect(delay1).connect(mix1).connect(this.wet);
    this.input.connect(delay2).connect(mix2).connect(this.wet);
    this.wet.connect(this.output);

    const t = ctx.currentTime + 0.05;
    const t2 = t + BUFFER_TIME - FADE_TIME;
    mod1.start(t);
    mod2.start(t2);
    mod3.start(t);
    mod4.start(t2);
    fade1.start(t);
    fade2.start(t2);
    this.setSemitones(0);
  }

  private rampBuffer(up: boolean): AudioBuffer {
    const sr = this.ctx.sampleRate;
    const n1 = Math.round(BUFFER_TIME * sr);
    const n2 = Math.round((BUFFER_TIME - 2 * FADE_TIME) * sr);
    const buf = this.ctx.createBuffer(1, n1 + n2, sr);
    const p = buf.getChannelData(0);
    for (let i = 0; i < n1; i++) p[i] = up ? (n1 - i) / n1 : i / n1;
    return buf;
  }

  private fadeBuffer(): AudioBuffer {
    const sr = this.ctx.sampleRate;
    const n1 = Math.round(BUFFER_TIME * sr);
    const n2 = Math.round((BUFFER_TIME - 2 * FADE_TIME) * sr);
    const fade = Math.round(FADE_TIME * sr);
    const buf = this.ctx.createBuffer(1, n1 + n2, sr);
    const p = buf.getChannelData(0);
    for (let i = 0; i < n1; i++) p[i] = i < fade ? Math.sqrt(i / fade) : i >= n1 - fade ? Math.sqrt(1 - (i - (n1 - fade)) / fade) : 1;
    return buf;
  }

  setSemitones(semitones: number) {
    const now = this.ctx.currentTime;
    const ratio = 2 ** (semitones / 12);
    const off = Math.abs(semitones) < 0.05;
    this.dry.gain.setTargetAtTime(off ? 1 : 0, now, 0.02);
    this.wet.gain.setTargetAtTime(off ? 0 : 1, now, 0.02);
    if (off) return;
    // A delay ramping by `depth` over BUFFER_TIME plays at 1 ∓ depth / BUFFER_TIME: rising delay
    // lowers the pitch, falling delay raises it.
    const up = ratio > 1;
    const depth = Math.min(MAX_DEPTH, Math.abs(ratio - 1) * BUFFER_TIME);
    this.modDown.forEach((g) => g.gain.setValueAtTime(up ? 0 : 1, now));
    this.modUp.forEach((g) => g.gain.setValueAtTime(up ? 1 : 0, now));
    this.modDepth.forEach((g) => g.gain.setTargetAtTime(depth, now, 0.01));
  }

  dispose() {
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
      s.disconnect();
    }
    this.input.disconnect();
    this.output.disconnect();
  }
}

export class VoiceChangerEngine {
  private ctx: AudioContext | null = null;
  private nodes: {
    input: GainNode;
    bypass: GainNode;
    wet: GainNode;
    highpass: BiquadFilterNode;
    lowpass: BiquadFilterNode;
    gate: GainNode;
    gateAnalyser: AnalyserNode;
    shifter: PitchShifter;
    toneLow: BiquadFilterNode;
    toneMid: BiquadFilterNode;
    toneHigh: BiquadFilterNode;
    formantLow: BiquadFilterNode;
    formantMid: BiquadFilterNode;
    formantHigh: BiquadFilterNode;
    presence: BiquadFilterNode;
    compressor: DynamicsCompressorNode;
    makeup: GainNode;
    out: GainNode;
    analyser: AnalyserNode;
    monitor: GainNode;
  } | null = null;
  private stream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private media: HTMLAudioElement | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private mediaUrl: string | null = null;
  private gateTimer: number | null = null;
  private listeners = new Set<Listener>();
  private settings: VoiceChangerSettings = { ...DEFAULT_CHANGER_SETTINGS };
  private _state: EngineState = { source: "none", running: false, bypass: false, monitor: true, fileName: null, position: 0, duration: 0, error: null };

  static isSupported(): boolean {
    return audioSupported();
  }

  static micSupported(): boolean {
    return micSupported();
  }

  get state(): EngineState {
    return this._state;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this._state);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<EngineState>) {
    this._state = { ...this._state, ...patch };
    for (const l of this.listeners) l(this._state);
  }

  /** The analyser after processing (or bypass), for visualizations. */
  get analyser(): AnalyserNode | null {
    return this.nodes?.analyser ?? null;
  }

  private ensureGraph(): AudioContext {
    if (this.ctx && this.nodes) return this.ctx;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx({ latencyHint: "interactive" });
    const biquad = (type: BiquadFilterType, frequency: number, Q = 0.7) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = frequency;
      f.Q.value = Q;
      return f;
    };
    const n = {
      input: ctx.createGain(),
      bypass: ctx.createGain(),
      wet: ctx.createGain(),
      highpass: biquad("highpass", 60),
      lowpass: biquad("lowpass", 16000),
      gate: ctx.createGain(),
      gateAnalyser: ctx.createAnalyser(),
      shifter: new PitchShifter(ctx),
      toneLow: biquad("lowshelf", 180),
      toneMid: biquad("peaking", 900, 0.8),
      toneHigh: biquad("highshelf", 5000),
      formantLow: biquad("lowshelf", 300),
      formantMid: biquad("peaking", 1400, 1),
      formantHigh: biquad("highshelf", 3200),
      presence: biquad("peaking", 3000, 1.1),
      compressor: ctx.createDynamicsCompressor(),
      makeup: ctx.createGain(),
      out: ctx.createGain(),
      analyser: ctx.createAnalyser(),
      monitor: ctx.createGain(),
    };
    n.analyser.fftSize = 2048;
    n.analyser.smoothingTimeConstant = 0.75;
    n.gateAnalyser.fftSize = 1024;
    n.bypass.gain.value = 0;
    n.input.connect(n.bypass).connect(n.out);
    n.input.connect(n.gateAnalyser);
    n.input
      .connect(n.highpass)
      .connect(n.lowpass)
      .connect(n.gate)
      .connect(n.shifter.input);
    n.shifter.output
      .connect(n.toneLow)
      .connect(n.toneMid)
      .connect(n.toneHigh)
      .connect(n.formantLow)
      .connect(n.formantMid)
      .connect(n.formantHigh)
      .connect(n.presence)
      .connect(n.compressor)
      .connect(n.makeup)
      .connect(n.wet)
      .connect(n.out);
    n.out.connect(n.analyser).connect(n.monitor).connect(ctx.destination);
    this.ctx = ctx;
    this.nodes = n;
    this.applySettings();
    this.applyBypass();
    this.applyMonitor();
    return ctx;
  }

  /** Stops whichever source is active (keeps the graph). */
  private stopSource() {
    if (this.micSource) {
      this.micSource.disconnect();
      this.micSource = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.media) {
      this.media.pause();
      this.media.ontimeupdate = null;
      this.media.onended = null;
      this.media.onloadedmetadata = null;
      this.media.removeAttribute("src");
      this.media.load();
      this.media = null;
    }
    if (this.mediaSource) {
      this.mediaSource.disconnect();
      this.mediaSource = null;
    }
    if (this.mediaUrl) {
      URL.revokeObjectURL(this.mediaUrl);
      this.mediaUrl = null;
    }
    this.stopGate();
  }

  /** Live microphone monitoring. Throws a readable Error when the mic can't be used. */
  async startMicrophone(): Promise<void> {
    if (!VoiceChangerEngine.micSupported()) throw new Error("This browser can't access a microphone.");
    const ctx = this.ensureGraph();
    this.stopSource();
    this.set({ monitor: true });
    this.applyMonitor();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: this.settings.echoRemoval, noiseSuppression: this.settings.noiseReduction > 0.5, autoGainControl: false },
      });
    } catch (e) {
      const name = (e as DOMException)?.name;
      const message = name === "NotAllowedError" || name === "SecurityError" ? "Microphone access was blocked. Allow it in the browser's address bar and try again." : "No microphone could be started. Check that one is connected.";
      this.set({ error: message, source: "none", running: false });
      throw new Error(message, { cause: e });
    }
    await ctx.resume();
    this.stream = stream;
    this.micSource = ctx.createMediaStreamSource(stream);
    this.micSource.connect(this.nodes!.input);
    // Mute live speaker monitoring by default for mic input to prevent acoustic feedback/echo.
    this.set({ source: "microphone", running: true, monitor: false, fileName: null, position: 0, duration: 0, error: null });
    this.applyMonitor();
    this.startGate();
  }

  /** Loads an audio file to preview (paused). */
  async loadFile(file: File): Promise<void> {
    const ctx = this.ensureGraph();
    this.stopSource();
    this.set({ monitor: true });
    this.applyMonitor();
    const url = URL.createObjectURL(file);
    const media = new Audio();
    media.preload = "auto";
    media.src = url;
    // Time-stretch: speed changes without changing pitch (the shifter handles pitch).
    (media as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
    media.playbackRate = this.settings.speed;
    await new Promise<void>((resolve, reject) => {
      media.onloadedmetadata = () => resolve();
      media.onerror = () => reject(new Error("This file can't be played. Try MP3, WAV, M4A, WebM or OGG."));
    }).catch((e: Error) => {
      URL.revokeObjectURL(url);
      this.set({ error: e.message });
      throw e;
    });
    this.media = media;
    this.mediaUrl = url;
    this.mediaSource = ctx.createMediaElementSource(media);
    this.mediaSource.connect(this.nodes!.input);
    media.ontimeupdate = () => this.set({ position: media.currentTime });
    media.onended = () => {
      this.set({ running: false, position: 0 });
      this.stopGate();
    };
    this.set({ source: "file", running: false, fileName: file.name, position: 0, duration: Number.isFinite(media.duration) ? media.duration : 0, error: null });
  }

  async play(): Promise<void> {
    if (!this.media || !this.ctx) return;
    await this.ctx.resume();
    if (this.media.ended) this.media.currentTime = 0;
    await this.media.play();
    this.set({ running: true });
    this.startGate();
  }

  pause() {
    this.media?.pause();
    this.stopGate();
    this.set({ running: false });
  }

  seek(seconds: number) {
    if (!this.media) return;
    this.media.currentTime = Math.max(0, Math.min(seconds, this.media.duration || 0));
    this.set({ position: this.media.currentTime });
  }

  /** Stops the source (mic released, file unloaded). */
  stop() {
    this.stopSource();
    this.set({ source: "none", running: false, fileName: null, position: 0, duration: 0 });
  }

  setSettings(s: VoiceChangerSettings) {
    const echoChanged = s.echoRemoval !== this.settings.echoRemoval || s.noiseReduction > 0.5 !== this.settings.noiseReduction > 0.5;
    this.settings = { ...s };
    this.applySettings();
    if (echoChanged && this.stream) {
      for (const t of this.stream.getAudioTracks()) void t.applyConstraints({ echoCancellation: s.echoRemoval, noiseSuppression: s.noiseReduction > 0.5 }).catch(() => undefined);
    }
  }

  setBypass(bypass: boolean) {
    this.set({ bypass });
    this.applyBypass();
  }

  /** Whether processed audio reaches the speakers (visuals keep running either way). */
  setMonitor(monitor: boolean) {
    this.set({ monitor });
    this.applyMonitor();
  }

  private applyBypass() {
    if (!this.nodes || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.nodes.bypass.gain.setTargetAtTime(this._state.bypass ? 1 : 0, now, 0.015);
    this.nodes.wet.gain.setTargetAtTime(this._state.bypass ? 0 : 1, now, 0.015);
  }

  private applyMonitor() {
    if (!this.nodes || !this.ctx) return;
    this.nodes.monitor.gain.setTargetAtTime(this._state.monitor ? 1 : 0, this.ctx.currentTime, 0.02);
  }

  private applySettings() {
    const n = this.nodes;
    const ctx = this.ctx;
    if (!n || !ctx) return;
    const s = this.settings;
    const now = ctx.currentTime;
    const to = (p: AudioParam, v: number) => p.setTargetAtTime(v, now, 0.03);

    n.shifter.setSemitones(effectivePitch(s));
    if (this.media) this.media.playbackRate = s.speed;

    const [tl, tm, th] = TONE_EQ[s.tone];
    to(n.toneLow.gain, tl);
    to(n.toneMid.gain, tm);
    to(n.toneHigh.gain, th);
    const g = GENDER_SHIFT[s.gender].eq;
    const a = AGE_SHIFT[s.age].eq;
    to(n.formantLow.gain, g[0] + a[0]);
    to(n.formantMid.gain, g[1] + a[1]);
    to(n.formantHigh.gain, g[2] + a[2]);

    // Noise reduction: band-limit to the speech range as it increases.
    to(n.highpass.frequency, 40 + s.noiseReduction * 180);
    to(n.lowpass.frequency, 16000 - s.noiseReduction * 8000);

    // Enhancement + Clarity + Energy + Voice Style: compression, presence and make-up gain.
    const e = s.enhancement;
    const clarity = s.clarity ?? 0.7;
    const energy = s.energy ?? 0.5;
    const stylePresence = s.voiceStyle === "sales" || s.voiceStyle === "support" ? 1.5 : s.voiceStyle === "formal" ? -0.5 : 0;
    to(n.presence.gain, e * 4 + (clarity - 0.5) * 6 + stylePresence);
    to(n.compressor.threshold, -12 - e * 18 - energy * 8);
    to(n.compressor.ratio, 1.5 + e * 5 + energy * 2);
    to(n.compressor.knee, 18);
    n.compressor.attack.setValueAtTime(0.005, now);
    n.compressor.release.setValueAtTime(0.18, now);
    to(n.makeup.gain, 0.9 + e * 0.45 + energy * 0.35);

    if (s.noiseReduction <= 0) this.stopGate();
    else if (this._state.running) this.startGate();
  }

  /** Noise gate: closes when the input's RMS falls below a threshold set by noise reduction. */
  private startGate() {
    if (this.gateTimer !== null || !this.nodes || !this.ctx || this.settings.noiseReduction <= 0) return;
    const { gateAnalyser, gate } = this.nodes;
    const data = new Float32Array(gateAnalyser.fftSize);
    let open = true;
    this.gateTimer = window.setInterval(() => {
      if (!this.ctx) return;
      gateAnalyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (const v of data) sum += v * v;
      const rms = Math.sqrt(sum / data.length);
      // −60 dBFS … −32 dBFS threshold.
      const threshold = 10 ** ((-60 + this.settings.noiseReduction * 28) / 20);
      const shouldOpen = rms > threshold * (open ? 0.7 : 1);
      if (shouldOpen !== open) {
        open = shouldOpen;
        gate.gain.setTargetAtTime(open ? 1 : 0.05 + (1 - this.settings.noiseReduction) * 0.25, this.ctx.currentTime, open ? 0.005 : 0.08);
      }
    }, 20);
  }

  private stopGate() {
    if (this.gateTimer !== null) {
      window.clearInterval(this.gateTimer);
      this.gateTimer = null;
    }
    if (this.nodes && this.ctx) this.nodes.gate.gain.setTargetAtTime(1, this.ctx.currentTime, 0.01);
  }

  /** Releases the microphone, the file and the audio context. The engine can't be reused. */
  dispose() {
    this.stopSource();
    this.nodes?.shifter.dispose();
    this.nodes = null;
    const ctx = this.ctx;
    this.ctx = null;
    void ctx?.close().catch(() => undefined);
    this.listeners.clear();
  }
}
