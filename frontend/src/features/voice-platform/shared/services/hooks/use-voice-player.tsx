import * as React from "react";
import { toast } from "@wavenexa/ui";
import { ApiError } from "@/services/api/client";
import type { SpeechRequest, SpeechResult, VoiceGender } from "@/features/voice-platform/shared/models/types";
import { useVoiceApi } from "../api";

/**
 * One audio player for the whole Voice Platform: starting a preview stops the previous one.
 * Plays provider audio (an <audio> element) or, in demo mode, speaks with the browser's
 * speech synthesis using the same voice settings, so every preview works without an API key.
 */
type Status = "idle" | "loading" | "playing";

export interface SpokenLine {
  text: string;
  gender?: VoiceGender;
  language?: string;
  rate?: number;
  pitch?: number;
}

interface PlayerContext {
  activeKey: string | null;
  status: Status;
  /** Play a speech result under `key` (a button id, voice id …). */
  play: (key: string, result: SpeechResult) => void;
  /** Speak several lines one after another (recordings, simulated conversations). */
  speakLines: (key: string, lines: SpokenLine[]) => void;
  setLoading: (key: string) => () => boolean;
  stop: () => void;
  supported: boolean;
}

const Ctx = React.createContext<PlayerContext | null>(null);

const FEMALE = /female|woman|samantha|victoria|karen|moira|tessa|veena|zira|susan|hazel|heera|aria|jenny|libby|sonia|neerja|swara|google uk english female|monica|paulina|amelie|anna/i;
const MALE = /male|man|daniel|alex|fred|rishi|david|mark|george|ravi|guy|ryan|prabhat|madhur|google uk english male|jorge|thomas|diego/i;

function pickVoice(lang: string | undefined, gender: VoiceGender | undefined): SpeechSynthesisVoice | null {
  if (typeof speechSynthesis === "undefined") return null;
  const voices = speechSynthesis.getVoices();
  if (!voices.length) return null;
  const want = (lang ?? "en-US").toLowerCase();
  const base = want.split("-")[0]!;
  const exact = voices.filter((v) => v.lang.toLowerCase().replace("_", "-") === want);
  const sameLang = voices.filter((v) => v.lang.toLowerCase().startsWith(base));
  const pool = exact.length ? exact : sameLang.length ? sameLang : voices.filter((v) => v.lang.toLowerCase().startsWith("en"));
  const byGender = gender === "female" ? pool.filter((v) => FEMALE.test(v.name) && !/\bmale\b/i.test(v.name.replace(/female/i, ""))) : gender === "male" ? pool.filter((v) => MALE.test(v.name) && !FEMALE.test(v.name)) : [];
  return byGender[0] ?? pool[0] ?? voices[0] ?? null;
}

/** Semitones (-12 … 12) → speechSynthesis pitch (0 … 2). */
const pitchOf = (semitones: number) => Math.min(2, Math.max(0, 1 + semitones / 12));

export function VoicePlayerProvider({ children }: { children: React.ReactNode }) {
  const [activeKey, setActiveKey] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<Status>("idle");
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const tokenRef = React.useRef(0);
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;

  // Voices load asynchronously in Chrome.
  React.useEffect(() => {
    if (!supported) return;
    speechSynthesis.getVoices();
    const onChange = () => speechSynthesis.getVoices();
    speechSynthesis.addEventListener?.("voiceschanged", onChange);
    return () => speechSynthesis.removeEventListener?.("voiceschanged", onChange);
  }, [supported]);

  const halt = React.useCallback(() => {
    tokenRef.current += 1;
    if (audioRef.current) {
      const audio = audioRef.current;
      audio.onended = audio.onerror = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      audioRef.current = null;
    }
    if (supported) speechSynthesis.cancel();
  }, [supported]);

  const stop = React.useCallback(() => {
    halt();
    setActiveKey(null);
    setStatus("idle");
  }, [halt]);

  React.useEffect(() => stop, [stop]);

  const finish = React.useCallback((token: number) => {
    if (token !== tokenRef.current) return;
    setActiveKey(null);
    setStatus("idle");
  }, []);

  const speakLines = React.useCallback(
    (key: string, lines: SpokenLine[]) => {
      halt();
      const token = tokenRef.current;
      if (!supported || !lines.length) {
        toast.error("This browser can't play simulated voices.");
        return finish(token);
      }
      setActiveKey(key);
      setStatus("playing");
      lines.forEach((line, i) => {
        const u = new SpeechSynthesisUtterance(line.text);
        const v = pickVoice(line.language, line.gender);
        if (v) u.voice = v;
        u.lang = line.language ?? v?.lang ?? "en-US";
        u.rate = Math.min(2, Math.max(0.5, line.rate ?? 1));
        u.pitch = line.pitch ?? 1;
        if (i === lines.length - 1) {
          u.onend = () => finish(token);
          u.onerror = () => finish(token);
        }
        speechSynthesis.speak(u);
      });
    },
    [finish, halt, supported],
  );

  const play = React.useCallback(
    (key: string, result: SpeechResult) => {
      if (result.mode === "provider" && result.audioUrl) {
        halt();
        const token = tokenRef.current;
        const audio = new Audio();
        audio.volume = Math.min(1, Math.max(0, result.settings.volume));
        audioRef.current = audio;
        const complete = (message?: string) => {
          if (token !== tokenRef.current || audioRef.current !== audio) return;
          audio.onended = audio.onerror = null;
          audioRef.current = null;
          finish(token);
          if (message) toast.error(message);
        };
        audio.onended = () => complete();
        audio.onerror = () => complete(audio.error?.code === 2
          ? "The voice preview could not load. Check your connection and try again."
          : "The browser could not decode this voice preview. Check the provider audio format.");
        audio.src = result.audioUrl;
        setActiveKey(key);
        setStatus("playing");
        void audio.play().catch((error: unknown) => complete(
          error instanceof Error && error.name === "NotAllowedError"
            ? "Playback was blocked. Allow sound for this site and try again."
            : "The voice preview could not start. Check your audio device and the provider format.",
        ));
        return;
      }
      // Simulated: one utterance per sentence approximates pause timing.
      const s = result.settings;
      const sentences = result.text.split(/(?<=[.!?])\s+/).filter(Boolean);
      speakLines(
        key,
        sentences.map((text) => ({ text, gender: result.voice.gender, language: result.voice.language, rate: s.speed, pitch: pitchOf(s.pitch) })),
      );
    },
    [finish, halt, speakLines],
  );

  const setLoading = React.useCallback(
    (key: string) => {
      halt();
      setActiveKey(key);
      setStatus("loading");
      const token = tokenRef.current;
      return () => token === tokenRef.current;
    },
    [halt],
  );

  const value = React.useMemo(() => ({ activeKey, status, play, speakLines, setLoading, stop, supported }), [activeKey, status, play, speakLines, setLoading, stop, supported]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useVoicePlayer(): PlayerContext {
  const ctx = React.useContext(Ctx);
  if (!ctx) throw new Error("useVoicePlayer must be used inside <VoicePlayerProvider> (the voice layout provides it).");
  return ctx;
}

/**
 * Synthesize + play: `speak("preview-v1", { voiceId, text })`. Calls `POST /voice/speech` (the
 * provider through the platform) and plays the result. `note` explains a simulated result.
 */
export function useSpeak() {
  const { api } = useVoiceApi();
  const player = useVoicePlayer();
  const [note, setNote] = React.useState<string | null>(null);
  const [last, setLast] = React.useState<SpeechResult | null>(null);

  const speak = React.useCallback(
    async (key: string, req: SpeechRequest & { agentId?: string }) => {
      if (player.activeKey === key && player.status !== "idle") return player.stop();
      const isCurrent = player.setLoading(key);
      try {
        const result = await api.post<SpeechResult>("/speech", req);
        if (!isCurrent()) return;
        setNote(result.note);
        setLast(result);
        player.play(key, result);
        return result;
      } catch (e) {
        if (!isCurrent()) return;
        player.stop();
        toast.error(e instanceof ApiError ? e.message : "Speech failed.");
      }
    },
    [api, player],
  );

  return {
    speak,
    stop: player.stop,
    note,
    last,
    isActive: (key: string) => player.activeKey === key && player.status !== "idle",
    isLoading: (key: string) => player.activeKey === key && player.status === "loading",
    isPlaying: (key: string) => player.activeKey === key && player.status === "playing",
  };
}
