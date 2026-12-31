import { retryDelay, reportFailure } from "@/services/api/recovery";
import * as React from "react";
import { toast } from "@wavenexa/ui";
import { ApiError } from "@/services/api/client";
import { useVoiceApi } from "@/features/voice-platform/shared/services/api";
import type { Room } from "livekit-client";

interface Session {
  abort: AbortController;
  audio: HTMLAudioElement;
  room?: Room;
  recording?: import("livekit-client").LocalTrack;
  timer?: number;
  turn?: AbortController;
  path?: string;
  close: () => void;
}

export function useLivePreview(agentId: string) {
  const { api, organizationId } = useVoiceApi();
  const ref = React.useRef<Session | null>(null);
  const [state, setState] = React.useState<"off" | "connecting" | "ready" | "answering">("off");
  const [tts, setTts] = React.useState("ElevenLabs");
  const [local, setLocal] = React.useState(false);
  const [mic, setMic] = React.useState<"off" | "starting" | "recording" | "transcribing">("off");
  const [blocked, setBlocked] = React.useState(false);
  const end = React.useCallback(() => ref.current?.close(), []);
  React.useEffect(() => {
    window.addEventListener("pagehide", end);
    return () => {
      window.removeEventListener("pagehide", end);
      end();
    };
  }, [end, agentId, organizationId]);

  const start = async () => {
    if (ref.current) return;
    const path = "/agents/" + agentId + "/live";
    const audio = new Audio();
    const abort = new AbortController();
    const session: Session = {
      audio, abort,
      close() {
        if (ref.current !== session) return;
        ref.current = null;
        abort.abort();
        session.recording?.stop();
        clearTimeout(session.timer);
        setLocal(false);
        setMic("off");
        audio.pause();
        audio.srcObject = null;
        void session.room?.disconnect();
        if (session.path) void api.delete(session.path).catch(() => {});
        setState("off");
        setBlocked(false);
      },
    };
    ref.current = session;
    setState("connecting");
    const timer = window.setTimeout(() => {
      session.close();
      toast.error("The voice connection timed out.");
    }, 30000);
    abort.signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
    try {
      const { Room, RoomEvent, Track } = await import("livekit-client");
      if (abort.signal.aborted) return;
      const details = await api.post<{ id: string; url: string; token: string; local: boolean; tts: string }>(path, {}, abort.signal);
      if (abort.signal.aborted) return;
      setLocal(details.local);
      setTts(details.tts);
      session.path = path + "/" + details.id;
      const room = session.room = new Room({ reconnectPolicy: {
        nextRetryDelayInMs: ({ retryCount }) => retryCount < 3 ? retryDelay(retryCount) : null,
      } });
      room.on(RoomEvent.Reconnecting, () => {
        if (abort.signal.aborted) return;
        setState("connecting");
        toast.error("Live audio interrupted. Reconnecting...", { id: "preview-connection" });
      });
      room.on(RoomEvent.Reconnected, () => {
        if (abort.signal.aborted) return;
        setState(session.turn ? "answering" : "ready");
        toast.success("Live audio restored", { id: "preview-connection" });
      });
      room.on(RoomEvent.Disconnected, session.close);
      room.on(RoomEvent.ParticipantDisconnected, session.close);
      room.on(RoomEvent.TrackSubscribed, (track, _, participant) => {
        if (abort.signal.aborted || participant.identity !== "agent" || track.kind !== Track.Kind.Audio) return;
        clearTimeout(timer);
        track.attach(audio);
        setState("ready");
        void audio.play().catch(() => { if (!abort.signal.aborted) setBlocked(true); });
      });
      await room.connect(details.url, details.token);
      if (abort.signal.aborted) await room.disconnect();
    } catch (e) {
      if (!abort.signal.aborted) {
        reportFailure(e, "mutation");
        session.close();
        if (e instanceof ApiError && e.status === 404) {
          toast.error("Live voice test isn't available on the server yet. Redeploy the backend, or keep chatting below.");
        } else {
          toast.error(e instanceof ApiError ? e.message : "Could not join the live test. Check your connection.");
        }
      }
    } finally {
      if (abort.signal.aborted) clearTimeout(timer);
    }
  };

  const turn = async (message: string, history: { role: string; content: string }[], language: string) => {
    const session = ref.current;
    if (!session?.path || session.turn || state !== "ready" || blocked) throw Error("Voice session unavailable");
    setState("answering");
    const current = session.turn = new AbortController();
    const signal = AbortSignal.any([current.signal, session.abort.signal]);
    try {
      const result = await api.post<{ reply: string }>(session.path, { message, history, language }, signal);
      signal.throwIfAborted();
      return result;
    } catch (e) {
      if (!signal.aborted) {
        reportFailure(e, "mutation");
        toast.error(e instanceof ApiError ? e.message : "The live reply failed. Check the voice and language model.");
        if (!(e instanceof ApiError) || [401, 403, 404].includes(e.status) || e.code === "LIVE_EXPIRED") session.close();
      }
      throw e;
    } finally {
      session.turn = undefined;
      if (!session.abort.signal.aborted) setState(s => s === "connecting" ? s : "ready");
    }
  };

  const toggleMic = async (send: (text: string) => void) => {
    const session = ref.current;
    if (!local || !session?.room || !session.path || state !== "ready") return;
    const room = session.room;
    try {
      if (session.recording) {
        clearTimeout(session.timer);
        setMic("transcribing");
        const track = session.recording;
        session.recording = undefined;
        await room.localParticipant.unpublishTrack(track, true);
        track.stop();
        const result = await api.post<{ text: string }>(session.path + "/transcript", {}, session.abort.signal);
        if (ref.current === session) {
          setMic("off");
          send(result.text);
        }
      } else {
        setMic("starting");
        const { createLocalAudioTrack } = await import("livekit-client");
        const track = await createLocalAudioTrack({ echoCancellation: true, noiseSuppression: true });
        if (ref.current !== session) return track.stop();
        session.recording = track;
        await room.localParticipant.publishTrack(track);
        if (ref.current !== session) return track.stop();
        setMic("recording");
        session.timer = window.setTimeout(() => {
          if (ref.current === session && session.recording === track) void toggleMic(send);
        }, 29000);
      }
    } catch (e) {
      if (ref.current === session) {
        reportFailure(e, "mutation");
        if (e instanceof ApiError && (e.code?.startsWith("WHISPER_") || e.code?.startsWith("MIC_"))) setMic("off");
        else session.close();
        toast.error(e instanceof ApiError ? e.message : "Check microphone permissions and your Whisper server.");
      }
    }
  };

  const resume = () => {
    const session = ref.current;
    if (session) void session.audio.play().then(() => setBlocked(false)).catch(() => toast.error("Allow sound for this site."));
  };
  return { start, end, state, turn, blocked, resume, local, tts, mic, toggleMic, interrupt: () => ref.current?.turn?.abort() };
}
