import * as React from "react";
import { dynamic } from "@/shared/controllers/router";
import { Alert, Button, Card, Label, Switch, Tabs, TabsList, TabsTrigger, cn } from "@wavenexa/ui";
import { motion, useReducedMotion } from "framer-motion";
import { FileAudio, Headphones, Info, Mic, MicOff, Pause, Play, RotateCcw, Square, UploadCloud } from "lucide-react";
import { BlockSkeleton } from "@/shared/views/components/lazy";
import type { VoiceChangerPreset, VoiceChangerSettings } from "@/features/voice-platform/shared/models/types";
import { VoicePage } from "@/features/voice-platform/shared/views/components/voice-page";
import { VoiceReadingScript } from "@/features/voice-platform/shared/views/components/reading-script";
import { formatDuration } from "@/features/voice-platform/shared/services/utils/format";
import { DEFAULT_CHANGER_SETTINGS } from "@/features/voice-platform/voice-changer/models/constants";
import { audioSupported, effectivePitch, micSupported, previewNotes, type EngineState } from "@/features/voice-platform/voice-changer/services/preview";
import { validateAndInspectAudio, type ValidatedAudioMetadata } from "@/features/voice-platform/voice-changer/services/audio-validation";
import { useChangerStudioMutations, usePresets, type AudioAnalysisResult } from "@/features/voice-platform/voice-changer/services/api";
import { useUnifiedVoiceMutations } from "@/features/voice-platform/library/services/unified-api";
import { ControlsPanel } from "@/features/voice-platform/voice-changer/views/components/controls-panel";
import { PresetsPanel } from "@/features/voice-platform/voice-changer/views/components/presets-panel";
import { WaveformPlayer } from "@/features/voice-platform/voice-changer/views/components/waveform-player";
import { TestConversationCard, VoiceStudioWorkspace } from "@/features/voice-platform/voice-changer/views/components/studio-panels";
import { useCreditBalance } from "@/features/foundation/billing/services/api";

// The canvas visualizer is client-only; the placeholder has the canvas's size and shape.
const AudioVisualizer = dynamic(() => import("@/features/voice-platform/voice-changer/views/components/visualizer").then((m) => m.AudioVisualizer), { ssr: false, loading: () => <BlockSkeleton className="h-40 w-full rounded-xl" /> });

import { VoiceChangerEngine } from "@/features/voice-platform/voice-changer/services/audio-engine";

type Engine = VoiceChangerEngine;

async function loadEngineModule() {
  return { VoiceChangerEngine };
}
const preloadEngine = () => undefined;

const IDLE: EngineState = { source: "none", running: false, bypass: false, monitor: true, fileName: null, position: 0, duration: 0, error: null };
const AUDIO_ACCEPT = "audio/*,.mp3,.wav,.m4a,.webm,.ogg";

/**
 * One engine per page; created in the browser the first time audio is started and disposed on
 * unmount. Until then, bypass / monitor choices are kept here and handed to the engine on creation.
 */
function useEngine(settings: VoiceChangerSettings) {
  const ref = React.useRef<Engine | null>(null);
  const [state, setState] = React.useState<EngineState>(IDLE);
  const [supported, setSupported] = React.useState(true);
  const settingsRef = React.useRef(settings);
  const prefs = React.useRef({ bypass: IDLE.bypass, monitor: IDLE.monitor });
  const mounted = React.useRef(false);

  React.useEffect(() => {
    mounted.current = true;
    if (!audioSupported()) setSupported(false);
    return () => {
      mounted.current = false;
      ref.current?.dispose();
      ref.current = null;
    };
  }, []);

  React.useEffect(() => {
    settingsRef.current = settings;
    ref.current?.setSettings(settings);
  }, [settings]);

  /** The engine, loading and creating it on first use; null if the page unmounted meanwhile. */
  const ensure = React.useCallback(async (): Promise<Engine | null> => {
    if (ref.current) return ref.current;
    const { VoiceChangerEngine } = await loadEngineModule();
    if (!mounted.current) return null;
    if (ref.current) return ref.current;
    const engine = new VoiceChangerEngine();
    engine.setSettings(settingsRef.current);
    engine.setBypass(prefs.current.bypass);
    engine.setMonitor(prefs.current.monitor);
    engine.subscribe(setState);
    ref.current = engine;
    return engine;
  }, []);

  const setBypass = React.useCallback((bypass: boolean) => {
    prefs.current.bypass = bypass;
    if (ref.current) ref.current.setBypass(bypass);
    else setState((s) => ({ ...s, bypass }));
  }, []);

  const setMonitor = React.useCallback((monitor: boolean) => {
    prefs.current.monitor = monitor;
    if (ref.current) ref.current.setMonitor(monitor);
    else setState((s) => ({ ...s, monitor }));
  }, []);

  return { engine: ref, ensure, setBypass, setMonitor, state, supported };
}

export function VoiceChangerPage() {
  const reduce = useReducedMotion();
  const [settings, setSettings] = React.useState<VoiceChangerSettings>(DEFAULT_CHANGER_SETTINGS);
  const { engine, ensure, setBypass, setMonitor, state, supported } = useEngine(settings);
  const [presetId, setPresetId] = React.useState<string | null>(null);
  const [mode, setMode] = React.useState<"microphone" | "file">("microphone");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);

  const applyPreset = React.useCallback((p: VoiceChangerPreset) => {
    setSettings({ ...p.settings });
    setPresetId(p.id);
  }, []);

  const startMic = async () => {
    if (!supported) return;
    setBusy(true);
    setError(null);
    try {
      const e = await ensure();
      if (!e) return;
      await e.startMicrophone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const studio = useChangerStudioMutations();
  const unifiedVoices = useUnifiedVoiceMutations();
  const presetsQuery = usePresets();
  const creditsQuery = useCreditBalance();
  const [uploadProgress, setUploadProgress] = React.useState<number | null>(null);
  const [audioMeta, setAudioMeta] = React.useState<ValidatedAudioMetadata | null>(null);
  const [storedAudioId, setStoredAudioId] = React.useState<string | null>(null);
  const [savedLibraryVoiceName, setSavedLibraryVoiceName] = React.useState<string | null>(null);
  const [analysis, setAnalysis] = React.useState<AudioAnalysisResult | null>(null);
  const [trimRange, setTrimRange] = React.useState<{ start: number; end: number }>({ start: 0, end: 0 });

  const loadFile = async (file: File | undefined, isRecorded = false) => {
    if (!file || !supported) return;
    setBusy(true);
    setError(null);
    setUploadProgress(15);
    try {
      const checked = await validateAndInspectAudio(file);
      if (!checked.valid || !checked.metadata) {
        setError(checked.error ?? "Invalid audio file.");
        setUploadProgress(null);
        return;
      }
      setAudioMeta(checked.metadata);
      setTrimRange({ start: 0, end: checked.metadata.duration });
      setUploadProgress(45);

      const form = new FormData();
      form.append("audio", file);
      const uploaded = await studio.uploadAudio.mutateAsync(form).catch(() => null);
      if (uploaded?.audioId) setStoredAudioId(uploaded.audioId);
      setUploadProgress(75);

      const analyzed = await studio.analyzeAudio
        .mutateAsync({
          ...(uploaded?.audioId ? { audioId: uploaded.audioId } : {}),
          fileName: checked.metadata.fileName,
          fileSize: checked.metadata.fileSize,
          duration: checked.metadata.duration,
          sampleRate: checked.metadata.sampleRate,
          channels: checked.metadata.channels,
          rms: checked.metadata.rms,
          peak: checked.metadata.peak,
          noiseFloor: checked.metadata.noiseFloor,
          zeroCrossingRate: checked.metadata.zeroCrossingRate,
        })
        .catch(() => null);
      if (analyzed) setAnalysis(analyzed);

      // Save automatically to the Central Voice Library so it is reusable in Voice Cloning & AI Agents.
      const libForm = new FormData();
      libForm.append("audio", file);
      libForm.append("voiceName", file.name.replace(/\.[^.]+$/, ""));
      libForm.append("voiceType", isRecorded ? "Recorded" : "Customized");
      libForm.append("duration", String(checked.metadata.duration));
      libForm.append("sampleRate", String(checked.metadata.sampleRate));
      libForm.append("bitRate", String(checked.metadata.bitRate));
      libForm.append("qualityScore", String(analyzed?.qualityScore ?? 88));
      libForm.append("noiseLevel", analyzed?.noiseEstimation.label ?? "Low");
      libForm.append("language", "en-US");
      const savedAsset = await (isRecorded ? unifiedVoices.recordVoice.mutateAsync(libForm) : unifiedVoices.uploadVoice.mutateAsync(libForm)).catch(() => null);
      if (savedAsset?.voiceName) setSavedLibraryVoiceName(savedAsset.voiceName);

      setUploadProgress(100);

      const e = await ensure();
      if (!e) return;
      await e.loadFile(file);
      await e.play();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setTimeout(() => setUploadProgress(null), 900);
    }
  };

  const switchMode = (m: string) => {
    stopClipRecording();
    engine.current?.stop();
    setError(null);
    setMode(m as "microphone" | "file");
  };

  const clipRecRef = React.useRef<{ recorder: MediaRecorder | null; stream: MediaStream | null; chunks: Blob[]; timer: number | null }>({
    recorder: null,
    stream: null,
    chunks: [],
    timer: null,
  });
  const [recordingClip, setRecordingClip] = React.useState(false);
  const [clipSeconds, setClipSeconds] = React.useState(0);

  const stopClipRecording = React.useCallback(() => {
    if (clipRecRef.current.timer !== null) {
      window.clearInterval(clipRecRef.current.timer);
      clipRecRef.current.timer = null;
    }
    const rec = clipRecRef.current.recorder;
    if (rec && rec.state !== "inactive") rec.stop();
    clipRecRef.current.stream?.getTracks().forEach((t) => t.stop());
    clipRecRef.current.stream = null;
    clipRecRef.current.recorder = null;
    setRecordingClip(false);
  }, []);

  React.useEffect(() => () => stopClipRecording(), [stopClipRecording]);

  React.useEffect(() => {
    if (state.source === "file" && state.running && trimRange.end > 0 && state.position >= trimRange.end) {
      engine.current?.pause();
      engine.current?.seek(trimRange.start);
    }
  }, [state.source, state.running, state.position, trimRange.start, trimRange.end]);

  const toggleClipRecording = async () => {
    if (recordingClip) {
      const rec = clipRecRef.current.recorder;
      if (rec && rec.state !== "inactive") rec.stop();
      return;
    }
    if (!micSupported() || typeof MediaRecorder === "undefined") {
      setError("Microphone recording isn't available in this browser.");
      return;
    }
    engine.current?.stop();
    setError(null);
    setClipSeconds(0);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(stream);
      const startedAt = Date.now();
      const timer = window.setInterval(() => setClipSeconds(Math.floor((Date.now() - startedAt) / 1000)), 250);
      clipRecRef.current = { recorder, stream, chunks, timer };
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = async () => {
        if (clipRecRef.current.timer !== null) {
          window.clearInterval(clipRecRef.current.timer);
          clipRecRef.current.timer = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        clipRecRef.current.stream = null;
        clipRecRef.current.recorder = null;
        setRecordingClip(false);
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        if (blob.size > 0) {
          const file = new File([blob], "voice-customization-sample.webm", { type: blob.type });
          setMode("file");
          await loadFile(file, true);
        }
      };
      recorder.start();
      setRecordingClip(true);
    } catch (e) {
      setError((e as Error).message || "Could not access microphone.");
    }
  };

  const notes = previewNotes(settings, state.source === "none" ? mode : state.source);
  const pitch = effectivePitch(settings);
  const live = state.source === "microphone" && state.running;

  return (
    <VoicePage
      title="Voice Customization"
      icon="WandSparkles"
      description="Shape pitch, tone, gender, age and clarity, and hear the result in real time. Save the settings as presets your team can reuse."
    >
      <Alert variant="info" title="Local preview">
        This page previews the effect in your browser with the Web Audio API. In production, voices are transformed by the provider&apos;s speech-to-speech (the ElevenLabs voice changer), which also applies accent and emotion.
      </Alert>

      {!supported && (
        <Alert variant="warning" title="Audio preview isn't available">
          This browser doesn&apos;t support the Web Audio API. You can still manage presets.
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-6 @5xl/workspace:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid min-w-0 grid-cols-1 gap-6">
          <motion.div initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
            <Card className="gap-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <Tabs value={mode} onValueChange={switchMode}>
                  <TabsList aria-label="Audio source">
                    <TabsTrigger value="microphone">
                      <Mic className="size-4" aria-hidden /> Microphone
                    </TabsTrigger>
                    <TabsTrigger value="file">
                      <FileAudio className="size-4" aria-hidden /> Audio file
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-2">
                    <Switch id="changer-bypass" checked={state.bypass} onCheckedChange={setBypass} disabled={!supported} />
                    <Label htmlFor="changer-bypass" className="text-sm">
                      Bypass (A/B)
                    </Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch id="changer-monitor" checked={state.monitor} onCheckedChange={setMonitor} disabled={!supported} />
                    <Label htmlFor="changer-monitor" className="text-sm">
                      Listen
                    </Label>
                  </div>
                </div>
              </div>

              <div className="relative">
                <AudioVisualizer
                  analyser={engine.current?.analyser ?? null}
                  active={state.running}
                  label={state.running ? `Live spectrum and waveform of the ${state.bypass ? "original" : "processed"} audio` : "Audio visualizer (idle)"}
                />
                <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-1.5">
                  {state.running && (
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", state.bypass ? "bg-muted text-muted-foreground" : "bg-primary text-primary-foreground")}>
                      {state.bypass ? "Original" : "Processed"}
                    </span>
                  )}
                  {live && <span className="rounded-full bg-destructive px-2 py-0.5 text-[11px] font-semibold text-destructive-foreground">Live</span>}
                </div>
                {!state.running && (
                  <p className="absolute inset-0 grid place-items-center px-4 text-center text-sm text-muted-foreground">
                    {mode === "microphone" ? "Start the microphone to hear and see your processed voice." : state.fileName ? "Paused" : "Upload a recording to preview it."}
                  </p>
                )}
              </div>

              {mode === "microphone" ? (
                <div className="grid gap-3">
                  <VoiceReadingScript compact />
                  <div className="flex flex-wrap items-center gap-2">
                    {state.source === "microphone" ? (
                      <Button variant="destructive" leftIcon={<MicOff />} onClick={() => engine.current?.stop()}>
                        Stop microphone
                      </Button>
                    ) : (
                      <Button leftIcon={<Mic />} onClick={startMic} onPointerEnter={preloadEngine} onFocus={preloadEngine} loading={busy} disabled={!supported || !micSupported() || recordingClip}>
                        Start microphone
                      </Button>
                    )}
                    <Button
                      variant={recordingClip ? "destructive" : "outline"}
                      leftIcon={recordingClip ? <Square className="fill-current" /> : <Mic />}
                      onClick={toggleClipRecording}
                      disabled={!supported || !micSupported() || state.source === "microphone"}
                    >
                      {recordingClip ? `Stop & preview clip (${formatDuration(clipSeconds)})` : "Record clip & preview"}
                    </Button>
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Headphones className="size-3.5" aria-hidden /> Listen is muted on mic to prevent echo (enable with headphones, or use Record clip &amp; preview).
                    </span>
                  </div>
                  {supported && !micSupported() && <p className="text-sm text-warning-700 dark:text-warning">This browser can&apos;t access a microphone. Use an audio file instead.</p>}
                </div>
              ) : (
                <div className="grid gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" leftIcon={<UploadCloud />} onClick={() => (preloadEngine(), fileInput.current?.click())} onPointerEnter={preloadEngine} onFocus={preloadEngine} loading={busy} disabled={!supported}>
                      {state.fileName ? "Choose another file" : "Choose audio file"}
                    </Button>
                    {state.source === "file" && (
                      <>
                        <Button
                          size="icon"
                          variant={state.running ? "soft" : "primary"}
                          aria-label={state.running ? "Pause" : "Play"}
                          onClick={() => (state.running ? engine.current?.pause() : void engine.current?.play().catch((e: Error) => setError(e.message)))}
                        >
                          {state.running ? <Pause className="fill-current" /> : <Play className="fill-current" />}
                        </Button>
                        <Button size="icon" variant="ghost" aria-label="Unload file" onClick={() => engine.current?.stop()}>
                          <Square className="size-4" />
                        </Button>
                      </>
                    )}
                  </div>
                  <input ref={fileInput} type="file" accept={AUDIO_ACCEPT} className="sr-only" tabIndex={-1} aria-label="Audio file" onChange={(e) => (void loadFile(e.target.files?.[0]), (e.target.value = ""))} />
                  {uploadProgress !== null && (
                    <div className="grid gap-1">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Validating, uploading &amp; analyzing audio…</span>
                        <span className="tabular-nums">{uploadProgress}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${uploadProgress}%` }} />
                      </div>
                    </div>
                  )}
                  {state.source === "file" && (
                    <WaveformPlayer
                      peaks={audioMeta?.peaks ?? Array.from({ length: 60 }, (_, i) => 0.25 + 0.55 * Math.abs(Math.sin(i * 0.4)))}
                      duration={state.duration || audioMeta?.duration || 0}
                      position={state.position}
                      running={state.running}
                      fileName={state.fileName}
                      onPlay={() => void engine.current?.play().catch((e: Error) => setError(e.message))}
                      onPause={() => engine.current?.pause()}
                      onSeek={(sec) => engine.current?.seek(sec)}
                      onReplay={() => {
                        engine.current?.seek(trimRange.start || 0);
                        void engine.current?.play().catch((e: Error) => setError(e.message));
                      }}
                      trimStart={trimRange.start}
                      trimEnd={trimRange.end || state.duration}
                      onTrimChange={(start, end) => setTrimRange({ start, end })}
                    />
                  )}
                </div>
              )}

              {savedLibraryVoiceName && (
                <Alert variant="success" title="Saved to Central Voice Library">
                  &ldquo;{savedLibraryVoiceName}&rdquo; is now available in Voice Library, Voice Cloning, and AI Agents.
                </Alert>
              )}

              {(error || state.error) && (
                <Alert variant="warning" title="Couldn't start the preview">
                  {error ?? state.error}
                </Alert>
              )}

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
                <span>
                  Effective pitch <strong className="tabular-nums text-foreground">{pitch > 0 ? "+" : ""}{pitch} st</strong>
                </span>
                <span>
                  Speed <strong className="tabular-nums text-foreground">{settings.speed.toFixed(2)}×</strong>
                </span>
                {settings.accent && (
                  <span>
                    Target accent <strong className="text-foreground">{settings.accent}</strong> (provider)
                  </span>
                )}
              </div>
              {notes.length > 0 && (
                <ul className="grid gap-1.5" aria-label="Preview notes">
                  {notes.map((n) => (
                    <li key={n} className="flex items-start gap-1.5 text-xs text-muted-foreground">
                      <Info className="mt-px size-3.5 shrink-0 text-info" aria-hidden />
                      {n}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </motion.div>

          <ControlsPanel
            value={settings}
            onChange={setSettings}
            action={
              <Button
                size="sm"
                variant="ghost"
                leftIcon={<RotateCcw />}
                onClick={() => {
                  setSettings(DEFAULT_CHANGER_SETTINGS);
                  setPresetId(null);
                }}
              >
                Reset
              </Button>
            }
          />

          <VoiceStudioWorkspace
            settings={settings}
            onApplySettings={(next) => {
              setSettings(next);
              setPresetId(null);
            }}
            selectedPreset={(presetsQuery.data ?? []).find((p) => p.id === presetId) ?? null}
            analysis={analysis}
            analyzing={studio.analyzeAudio.isPending}
            audioId={storedAudioId}
            duration={audioMeta?.duration ?? state.duration}
            noiseFloor={audioMeta?.noiseFloor}
            onPreviewGenerated={() => {
              void creditsQuery.refetch();
              if (state.source === "file") {
                engine.current?.seek(trimRange.start || 0);
                void engine.current?.play().catch(() => undefined);
              }
            }}
            creditsRemaining={creditsQuery.data?.remainingCredits}
            creditsUsed={creditsQuery.data?.usedCredits}
          />
        </div>

        <div className="min-w-0">
          <div className="grid gap-6 xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto xl:pr-1">
            <PresetsPanel settings={settings} activeId={presetId} onApply={applyPreset} />
            <TestConversationCard settings={settings} creditsRemaining={creditsQuery.data?.remainingCredits} />
          </div>
        </div>
      </div>
    </VoicePage>
  );
}
