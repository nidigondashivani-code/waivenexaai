import * as React from "react";
import { useReducedMotion } from "framer-motion";
import * as m from "framer-motion/m";
import { AlertCircle, ArrowRight, Loader2, Pause, Play, Volume2 } from "lucide-react";
import { Button, Stagger, StaggerItem, cn } from "@wavenexa/ui";
import { Link } from "@/shared/controllers/router";
import { Section, SectionHeading } from "@/app/marketing/views/components/section";
import { featurePath, getModule } from "@/config/modules";

interface DemoVoice {
  id: "olivia" | "sophia" | "james" | "arjun";
  name: string;
  gender: "Female" | "Male";
  tone: string;
  useCase: string;
  dialogue: string;
  avatarUrl: string;
  imagePosition?: string;
  audioUrl: string;
  /** Decorative resting waveform contour (used before playback / with reduced motion). */
  waveProfile: readonly number[];
}

const DEMO_VOICES: readonly DemoVoice[] = [
  {
    id: "olivia",
    name: "Olivia",
    gender: "Female",
    tone: "Warm, friendly and natural",
    useCase: "Customer Support",
    dialogue: "Hello! Thank you for contacting our customer support team. I'm Olivia, your AI assistant. How can I help you today?",
    avatarUrl: "/images/voices/olivia.jpg",
    imagePosition: "object-[50%_18%]",
    audioUrl: "/audio/voice-demos/olivia.mp3",
    waveProfile: [28, 46, 70, 52, 84, 62, 42, 76, 90, 58, 44, 80, 68, 36, 72, 86, 54, 48, 74, 40, 64, 50, 34, 24],
  },
  {
    id: "sophia",
    name: "Sophia",
    gender: "Female",
    tone: "Professional, confident and pleasant",
    useCase: "Receptionist and Appointment Booking",
    dialogue: "Good morning! I'm Sophia, your virtual receptionist. I'd be happy to help you schedule an appointment at your preferred time.",
    avatarUrl: "/images/voices/sophia.jpg",
    imagePosition: "object-[30%_18%]",
    audioUrl: "/audio/voice-demos/sophia.mp3",
    waveProfile: [24, 38, 60, 82, 68, 48, 74, 92, 64, 50, 78, 86, 46, 62, 88, 72, 40, 66, 80, 54, 36, 58, 42, 26],
  },
  {
    id: "james",
    name: "James",
    gender: "Male",
    tone: "Deep, clear and confident",
    useCase: "Sales and Lead Generation",
    dialogue: "Hello! I'm James, your AI sales assistant. I'd love to understand your business requirements and help you find the right solution.",
    avatarUrl: "/images/voices/james.jpg",
    imagePosition: "object-[68%_18%]",
    audioUrl: "/audio/voice-demos/james.mp3",
    waveProfile: [30, 54, 86, 74, 48, 92, 80, 60, 44, 88, 70, 52, 94, 76, 46, 68, 82, 58, 40, 72, 64, 42, 32, 24],
  },
  {
    id: "arjun",
    name: "Arjun",
    gender: "Male",
    tone: "Natural, calm and professional Indian English",
    useCase: "Customer Service and Business Automation",
    dialogue: "Hello! I'm Arjun, your intelligent virtual assistant. I'm here to answer your questions and make your experience as smooth as possible.",
    avatarUrl: "/images/voices/arjun.jpg",
    imagePosition: "object-[50%_20%]",
    audioUrl: "/audio/voice-demos/arjun.mp3",
    waveProfile: [22, 42, 64, 56, 78, 66, 46, 70, 84, 60, 48, 76, 62, 44, 80, 72, 50, 38, 68, 52, 36, 46, 30, 22],
  },
];

const BAR_COUNT = 24;

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

interface ManifestInfo {
  voices?: Record<string, { audioUrl?: string; durationSec?: number }>;
}

interface WaveformProps {
  profile: readonly number[];
  levels: number[] | null;
  progress: number;
  active: boolean;
  reducedMotion: boolean;
}

function AudioWaveform({ profile, levels, progress, active, reducedMotion }: WaveformProps) {
  return (
    <div aria-hidden className="flex h-10 items-center justify-between gap-[3px] px-0.5">
      {Array.from({ length: BAR_COUNT }, (_, i) => {
        const pct = (i / (BAR_COUNT - 1)) * 100;
        const played = active && pct <= progress;
        const base = profile[i % profile.length] ?? 40;
        const dynamic = levels && active && !reducedMotion ? levels[i] : base;
        const height = Math.max(16, Math.min(100, Math.round(dynamic)));
        return (
          <span
            key={i}
            className={cn(
              "block w-full max-w-[4px] flex-1 rounded-full transition-[height,background-color] duration-100",
              played ? "bg-brand-gradient" : active ? "bg-primary/25" : "bg-primary/18",
            )}
            style={{ height: `${height}%` }}
          />
        );
      })}
    </div>
  );
}

interface VoiceCardProps {
  voice: DemoVoice;
  isPlaying: boolean;
  isLoading: boolean;
  isActive: boolean;
  error: string | null;
  currentTime: number;
  duration: number;
  levels: number[] | null;
  unavailable: boolean;
  reducedMotion: boolean;
  onToggle: (voice: DemoVoice) => void;
  onSeek: (voice: DemoVoice, ratio: number) => void;
}

function VoiceCard({
  voice,
  isPlaying,
  isLoading,
  isActive,
  error,
  currentTime,
  duration,
  levels,
  unavailable,
  reducedMotion,
  onToggle,
  onSeek,
}: VoiceCardProps) {
  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const shownDuration = duration > 0 ? formatClock(duration) : "--:--";
  const shownCurrent = isActive ? formatClock(currentTime) : "0:00";

  return (
    <article
      aria-label={`${voice.name} — ${voice.useCase} demo voice`}
      className={cn(
        "group relative flex h-full min-w-0 flex-col overflow-hidden rounded-3xl border bg-white/90 p-5 shadow-[0_12px_36px_-20px_rgb(11_42_111/0.22)] backdrop-blur",
        "transition-[transform,box-shadow,border-color] duration-300 ease-out",
        "hover:-translate-y-1 hover:shadow-[0_22px_48px_-20px_rgb(0_102_255/0.28)] motion-reduce:hover:translate-y-0",
        isActive ? "border-primary/45 ring-2 ring-primary/25 shadow-[0_22px_50px_-20px_rgb(0_102_255/0.35)]" : "border-primary/12 hover:border-primary/30",
      )}
    >
      {/* Portrait header */}
      <div className="relative aspect-[5/4] w-full overflow-hidden rounded-2xl bg-gradient-to-br from-sky-brand-50 via-white to-primary-soft/60 ring-1 ring-primary/10">
        <img
          src={voice.avatarUrl}
          alt={`${voice.name}, ${voice.useCase} AI voice`}
          loading="lazy"
          decoding="async"
          width={400}
          height={320}
          className={cn(
            "size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03] motion-reduce:group-hover:scale-100",
            voice.imagePosition ?? "object-[50%_20%]",
          )}
        />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#0B2A6F]/55 via-[#0B2A6F]/15 to-transparent" />
        <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-semibold text-primary shadow-xs backdrop-blur">
            {voice.gender}
          </span>
        </div>
        {isPlaying && (
          <m.span
            initial={reducedMotion ? false : { opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-glow"
          >
            <Volume2 aria-hidden className="size-3" />
            Playing
          </m.span>
        )}
        <div className="absolute inset-x-3.5 bottom-2.5 flex items-end justify-between gap-2 text-white">
          <h3 className="text-xl font-extrabold leading-tight tracking-tight drop-shadow-xs">{voice.name}</h3>
        </div>
      </div>

      {/* Metadata & dialogue */}
      <div className="mt-4 flex flex-1 flex-col gap-2.5">
        <div className="sm:min-h-[5.25rem]">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-primary">{voice.useCase}</p>
          <p className="mt-1 text-sm font-medium text-foreground/85">{voice.tone}</p>
        </div>

        <blockquote className="rounded-2xl border border-primary/8 bg-primary-soft/35 px-3.5 py-3 text-xs leading-relaxed text-muted-foreground sm:min-h-[5.75rem]">
          “{voice.dialogue}”
        </blockquote>

        {/* Player controls pinned to card bottom for consistent alignment across rows */}
        <div className="mt-auto pt-2">
          <div
            className={cn(
              "rounded-2xl border p-3 transition-colors duration-200",
              isActive ? "border-primary/25 bg-primary-soft/45" : "border-primary/10 bg-slate-50/80",
            )}
          >
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onToggle(voice)}
                disabled={isLoading}
                aria-label={isPlaying ? `Pause ${voice.name}` : `Play ${voice.name} voice demo`}
                aria-pressed={isPlaying}
                className={cn(
                  "grid size-11 shrink-0 place-items-center rounded-full text-white shadow-md transition-[transform,box-shadow,background-color] duration-200",
                  "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/45",
                  "active:scale-95 motion-reduce:active:scale-100",
                  isPlaying
                    ? "bg-primary shadow-glow hover:bg-primary/90"
                    : "bg-brand-gradient hover:brightness-105",
                  unavailable && !isPlaying && "opacity-80",
                )}
              >
                {isLoading ? (
                  <Loader2 aria-hidden className="size-4.5 animate-spin" />
                ) : isPlaying ? (
                  <Pause aria-hidden className="size-4.5 fill-current" />
                ) : (
                  <Play aria-hidden className="ml-0.5 size-4.5 fill-current" />
                )}
              </button>

              <div className="min-w-0 flex-1">
                <AudioWaveform
                  profile={voice.waveProfile}
                  levels={isActive ? levels : null}
                  progress={progress}
                  active={isActive}
                  reducedMotion={reducedMotion}
                />
              </div>
            </div>

            <div className="mt-2.5 flex items-center gap-2.5">
              <input
                type="range"
                min={0}
                max={100}
                step={0.1}
                value={progress}
                disabled={!duration || duration <= 0}
                onChange={(e) => onSeek(voice, Number(e.target.value) / 100)}
                aria-label={`${voice.name} playback progress`}
                className="h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-primary/15 accent-primary disabled:cursor-not-allowed disabled:opacity-60"
                style={{
                  background: `linear-gradient(to right, var(--primary) ${progress}%, color-mix(in oklab, var(--primary) 15%, transparent) ${progress}%)`,
                }}
              />
              <span className="shrink-0 font-mono text-[11px] font-medium tabular-nums text-muted-foreground">
                {shownCurrent} / {shownDuration}
              </span>
            </div>

            <div className="mt-2 flex min-h-8 items-start gap-1.5 text-[11px] leading-snug">
              {error ? (
                <span role="status" className="flex items-start gap-1 font-medium text-amber-700">
                  <AlertCircle aria-hidden className="mt-px size-3.5 shrink-0" />
                  <span>{error}</span>
                </span>
              ) : unavailable ? (
                <span className="text-muted-foreground">Sample pending ElevenLabs setup</span>
              ) : (
                <span className="text-muted-foreground">
                  {isPlaying ? "Playing ElevenLabs demo sample" : "Click play to preview voice"}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

/**
 * Interactive AI Voice Experience showcase on the GAVOX AI landing page.
 * Plays pre-generated, reusable ElevenLabs audio assets stored under /audio/voice-demos/.
 * No API credentials are ever used or exposed in the browser, and no audio autoplays.
 */
export function VoiceExperience() {
  const reducedMotion = !!useReducedMotion();
  const [activeId, setActiveId] = React.useState<DemoVoice["id"] | null>(null);
  const [playingId, setPlayingId] = React.useState<DemoVoice["id"] | null>(null);
  const [loadingId, setLoadingId] = React.useState<DemoVoice["id"] | null>(null);
  const [currentTime, setCurrentTime] = React.useState(0);
  const [durations, setDurations] = React.useState<Record<string, number>>({});
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [unavailable, setUnavailable] = React.useState<Record<string, boolean>>({});
  const [levels, setLevels] = React.useState<number[] | null>(null);

  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = React.useRef<AudioContext | null>(null);
  const analyserRef = React.useRef<AnalyserNode | null>(null);
  const sourceRef = React.useRef<MediaElementAudioSourceNode | null>(null);
  const rafRef = React.useRef<number>(0);

  const stopMeter = React.useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    setLevels(null);
  }, []);

  const stopPlayback = React.useCallback(() => {
    stopMeter();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      try {
        audio.currentTime = 0;
      } catch {
        // Ignore reset errors before metadata loads.
      }
    }
    setPlayingId(null);
    setLoadingId(null);
    setActiveId(null);
    setCurrentTime(0);
  }, [stopMeter]);

  // Discover generated manifest metadata without failing loudly if assets haven't been generated yet.
  React.useEffect(() => {
    let cancelled = false;
    fetch("/audio/voice-demos/manifest.json")
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as ManifestInfo;
      })
      .then((manifest) => {
        if (cancelled) return;
        if (!manifest?.voices) {
          setUnavailable(Object.fromEntries(DEMO_VOICES.map((v) => [v.id, true])));
          return;
        }
        const missing: Record<string, boolean> = {};
        const knownDurations: Record<string, number> = {};
        for (const v of DEMO_VOICES) {
          const entry = manifest.voices[v.id];
          if (!entry) missing[v.id] = true;
          else if (typeof entry.durationSec === "number" && entry.durationSec > 0) {
            knownDurations[v.id] = entry.durationSec;
          }
        }
        if (Object.keys(missing).length) setUnavailable(missing);
        if (Object.keys(knownDurations).length) setDurations((prev) => ({ ...prev, ...knownDurations }));
      })
      .catch(() => {
        if (!cancelled) setUnavailable(Object.fromEntries(DEMO_VOICES.map((v) => [v.id, true])));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Ensure audio stops and resets cleanly when navigating away or hiding the page.
  React.useEffect(() => {
    const onPageHide = () => stopPlayback();
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      stopPlayback();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
        analyserRef.current = null;
        sourceRef.current = null;
      }
      audioRef.current = null;
    };
  }, [stopPlayback]);

  const startMeter = React.useCallback(
    (audio: HTMLAudioElement) => {
      if (reducedMotion || typeof window === "undefined") return;
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === "suspended") void ctx.resume().catch(() => {});
        if (!sourceRef.current) {
          sourceRef.current = ctx.createMediaElementSource(audio);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          analyser.smoothingTimeConstant = 0.78;
          sourceRef.current.connect(analyser);
          analyser.connect(ctx.destination);
          analyserRef.current = analyser;
        }
        const analyser = analyserRef.current;
        if (!analyser) return;
        const bins = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (!audio || audio.paused) {
            setLevels(null);
            return;
          }
          analyser.getByteFrequencyData(bins);
          const next = Array.from({ length: BAR_COUNT }, (_, i) => {
            const sample = bins[Math.floor((i / BAR_COUNT) * bins.length)] ?? 0;
            return Math.max(18, Math.min(100, Math.round((sample / 255) * 95 + 14)));
          });
          setLevels(next);
          rafRef.current = requestAnimationFrame(tick);
        };
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        // Fallback smoothly to static contour if Web Audio API is unavailable.
      }
    },
    [reducedMotion],
  );

  const ensureAudio = React.useCallback(() => {
    if (audioRef.current) return audioRef.current;
    const audio = new Audio();
    audio.preload = "none";
    audioRef.current = audio;
    return audio;
  }, []);

  const handleToggle = React.useCallback(
    (voice: DemoVoice) => {
      const audio = ensureAudio();

      // Pausing the currently playing voice.
      if (playingId === voice.id) {
        audio.pause();
        stopMeter();
        setPlayingId(null);
        return;
      }

      // Resuming the already-loaded active voice.
      if (activeId === voice.id && !errors[voice.id] && audio.src.endsWith(voice.audioUrl)) {
        setLoadingId(voice.id);
        audio
          .play()
          .then(() => {
            setLoadingId(null);
            setPlayingId(voice.id);
            startMeter(audio);
          })
          .catch(() => {
            setLoadingId(null);
            setPlayingId(null);
            setErrors((prev) => ({
              ...prev,
              [voice.id]: "Unable to play this audio sample yet. Run the ElevenLabs demo generator to add it.",
            }));
          });
        return;
      }

      // Switching to a different voice: stop previous playback cleanly first.
      stopMeter();
      audio.pause();
      setErrors((prev) => {
        const next = { ...prev };
        delete next[voice.id];
        return next;
      });
      setActiveId(voice.id);
      setPlayingId(null);
      setLoadingId(voice.id);
      setCurrentTime(0);

      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setDurations((prev) => ({ ...prev, [voice.id]: audio.duration }));
        }
      };
      audio.ontimeupdate = () => {
        setCurrentTime(audio.currentTime);
      };
      audio.onended = () => {
        stopMeter();
        setPlayingId(null);
        setCurrentTime(0);
        audio.currentTime = 0;
      };
      audio.onerror = () => {
        stopMeter();
        setLoadingId(null);
        setPlayingId(null);
        setUnavailable((prev) => ({ ...prev, [voice.id]: true }));
        setErrors((prev) => ({
          ...prev,
          [voice.id]: "Audio pending generation. Run scripts/generate-voice-demos.mjs with ELEVENLABS_API_KEY.",
        }));
      };

      audio.src = voice.audioUrl;
      audio.load();
      audio
        .play()
        .then(() => {
          setLoadingId(null);
          setPlayingId(voice.id);
          startMeter(audio);
        })
        .catch(() => {
          setLoadingId(null);
          setPlayingId(null);
          setErrors((prev) => ({
            ...prev,
            [voice.id]: "Demo audio not generated yet. Configure ELEVENLABS_API_KEY and run scripts/generate-voice-demos.mjs.",
          }));
        });
    },
    [activeId, ensureAudio, errors, playingId, startMeter, stopMeter],
  );

  const handleSeek = React.useCallback(
    (voice: DemoVoice, ratio: number) => {
      if (activeId !== voice.id) return;
      const audio = audioRef.current;
      const dur = audio && Number.isFinite(audio.duration) ? audio.duration : durations[voice.id] ?? 0;
      if (!audio || dur <= 0) return;
      const target = Math.max(0, Math.min(dur, ratio * dur));
      audio.currentTime = target;
      setCurrentTime(target);
    },
    [activeId, durations],
  );

  const voiceStudioHref = featurePath(getModule("voice"));

  return (
    <Section
      id="voice-experience"
      className="overflow-hidden bg-gradient-to-b from-white via-sky-brand-50/45 to-white"
    >
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-12 -z-10 mx-auto h-72 max-w-4xl rounded-full bg-primary/6 blur-3xl" />

      <SectionHeading
        id="voice-experience"
        kicker="AI Voice Experience"
        title="Experience Human-Like"
        highlight="AI Voices."
        lead="Discover natural, expressive and intelligent AI voices designed for real-world business conversations."
      />

      <Stagger
        inView
        interval={0.07}
        className="mt-10 grid grid-cols-1 items-stretch gap-5 sm:mt-14 sm:grid-cols-2 xl:grid-cols-4"
      >
        {DEMO_VOICES.map((voice) => (
          <StaggerItem key={voice.id} className="flex h-full min-w-0">
            <VoiceCard
              voice={voice}
              isPlaying={playingId === voice.id}
              isLoading={loadingId === voice.id}
              isActive={activeId === voice.id}
              error={errors[voice.id] ?? null}
              currentTime={activeId === voice.id ? currentTime : 0}
              duration={durations[voice.id] ?? 0}
              levels={activeId === voice.id ? levels : null}
              unavailable={!!unavailable[voice.id]}
              reducedMotion={reducedMotion}
              onToggle={handleToggle}
              onSeek={handleSeek}
            />
          </StaggerItem>
        ))}
      </Stagger>

      <div className="mt-10 flex flex-col items-center justify-center gap-3 text-center sm:mt-12">
        <Button asChild size="lg" rightIcon={<ArrowRight />}>
          <Link href={voiceStudioHref}>Explore Voice Studio</Link>
        </Button>
      </div>
    </Section>
  );
}
