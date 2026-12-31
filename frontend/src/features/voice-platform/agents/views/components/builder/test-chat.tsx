import * as React from "react";
import { ApiError } from "@/services/api/client";
import { Alert, Badge, Button, Card, Input, Spinner, Switch, cn } from "@wavenexa/ui";
import { BookOpen, Mic, RotateCcw, Send, Square, Volume2 } from "lucide-react";
import { DEFAULT_VOICE_SETTINGS, Waveform, useProfileOptions, useVoicePlayer, type SpeechResult, type VoiceAgent } from "@/features/voice-platform/shared";
import { useAgentReply } from "@/features/voice-platform/agents/services/api";
import { useLivePreview } from "@/features/voice-platform/agents/services/use-live-preview";
import { useDictation } from "@/features/voice-platform/agents/services/use-dictation";

interface Turn {
  id: number;
  role: "user" | "assistant";
  content: string;
  sources?: { documentId: string; title: string }[];
  handoff?: boolean;
  speech?: SpeechResult;
  note?: string;
}

/** Talk to the agent before publishing, by text or voice. It answers as it would on a real call, from its own knowledge. */
export function TestChat({ agent }: { agent: VoiceAgent }) {
  const reply = useAgentReply();
  const player = useVoicePlayer();
  const profiles = useProfileOptions();
  const nextId = React.useRef(0);
  const log = React.useRef<HTMLOListElement>(null);
  const [turns, setTurns] = React.useState<Turn[]>([]);
  const [draft, setDraft] = React.useState("");
  const [notice, setNotice] = React.useState<string | null>(null);
  const sending = React.useRef(false);
  const [speak, setSpeak] = React.useState(!!agent.voiceProfileId);
  const voice = profiles.data?.find((p) => p.id === agent.voiceProfileId);
  const live = useLivePreview(agent.id);
  const connected = live.state !== "off";
  const pending = reply.isPending || live.state === "answering";
  const disabled = agent.enabled === false;
  const recording = live.mic === "recording";
  const unavailable = disabled || live.blocked || live.state === "connecting";

  const send = async (raw: string) => {
    const message = raw.trim().slice(0, 2000);
    if (!message || pending || unavailable || sending.current) return;
    sending.current = true;
    setNotice(null);
    const history = turns.slice(-20).map(({ role, content }) => ({ role, content }));
    const asked: Turn = { id: nextId.current++, role: "user", content: message };
    setTurns((t) => [...t, asked]);
    setDraft("");
    try {
      if (connected) {
        const result = await live.turn(message, history, agent.languages.primary);
        const id = nextId.current++;
        setTurns((t) => [...t, { id, role: "assistant", content: result.reply }]);
        return;
      }
      const r = await reply.mutateAsync({ id: agent.id, message, history, speak });
      const id = nextId.current++;
      // The same player as every preview: provider audio, or the browser's voice in demo mode.
      const resolvedVoice = voice?.voice ?? {
        id: agent.voiceProfileId ?? "default",
        name: agent.voiceProfile?.name ?? "Agent voice",
        gender: "neutral" as const,
        language: agent.languages.primary,
        accent: "",
        providerKey: r.audio?.providerKey ?? "elevenlabs",
      };
      const speech: SpeechResult | undefined = r.audio
        ? {
            mode: r.audio.mode,
            audioUrl: r.audio.audioUrl,
            contentType: r.audio.contentType ?? null,
            text: r.reply,
            voice: resolvedVoice,
            settings: { ...DEFAULT_VOICE_SETTINGS, ...(voice?.settings ?? {}) },
            latencyMs: r.audio.latencyMs,
            characters: r.reply.length,
            providerKey: r.audio.providerKey,
            note: r.audio.note,
          }
        : undefined;
      setTurns((t) => [...t, { id, role: "assistant", content: r.reply, sources: r.sources, handoff: r.handoff, speech, note: r.audioError?.message }]);
      if (speech) player.play(`test-chat-${id}`, speech);
    } catch (error) {
      if (error instanceof ApiError && (error.status === 402 || error.code === "LLM_PROVIDER_BILLING")) {
        setNotice(error.code === "LLM_UPSTREAM"
          ? "The AI provider declined the request. Ask your administrator to check the configured model and provider credits."
          : error.message);
      }
      setTurns((t) => t.filter((x) => x.id !== asked.id));
      setDraft(current => current || message);
    } finally {
      sending.current = false;
    }
  };
  const browserMic = useDictation({ language: agent.languages.primary, onText: (text) => void send(text) });

  const mic = live.local ? { ...browserMic, supported: true, listening: recording, partial: "Listening..." } : browserMic;

  React.useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [turns, pending]);
  React.useEffect(() => {
    if (!connected) mic.cancel();
  }, [connected, mic.cancel]);

  return (
    <Card padding="none" className="min-w-0 gap-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold">Talk to {agent.name}</h3>
          <p className="text-xs text-muted-foreground">Type or speak. Answers come from the saved agent and its knowledge.</p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-medium">
            <Switch checked={speak} onCheckedChange={setSpeak} disabled={connected || !agent.voiceProfileId} aria-label="Speak answers" />
            Speak answers
          </label>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            leftIcon={<RotateCcw />}
            disabled={!turns.length || pending}
            onClick={() => {
              player.stop();
              setTurns([]);
              setNotice(null);
            }}
          >
            Restart
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-4 py-3">
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-sm font-semibold">{connected ? live.state === "connecting" ? "Connecting to LiveKit..." : "LiveKit connected" : "Live voice test"}</p>
          <p className="text-xs text-muted-foreground">
            {live.local ? "LiveKit microphone / Whisper / " + live.tts + ". Tap to record up to 29 seconds." : connected ? "Use the mic or type. Replies play through ElevenLabs. Ends after 5 minutes." :
              agent.voiceProfileId ? "Uses LiveKit and the configured speech services. Usage may consume credits." : "Save a voice profile to test live audio."}
          </p>
        </div>
        {live.state === "answering" && <Button type="button" size="sm" variant="outline" onClick={live.interrupt}>Interrupt</Button>}
        {live.blocked && <Button type="button" size="sm" onClick={live.resume}>Enable sound</Button>}
        <Button type="button" size="sm" variant={connected ? "outline" : "primary"}
          disabled={!connected && (disabled || !agent.voiceProfileId || pending || mic.listening)}
          onClick={() => {
            player.stop();
            mic.cancel();
            if (connected) live.end();
            else void live.start();
          }}>
          {connected ? "End test" : "Start live test"}
        </Button>
      </div>

      <ol ref={log} aria-live="polite" aria-label="Test conversation" className="grid max-h-96 min-h-40 content-start gap-2.5 overflow-y-auto p-4">
        {agent.personality.greeting && <Bubble name={agent.name} turn={{ id: -1, role: "assistant", content: agent.personality.greeting }} />}
        {turns.map((t) => {
          const key = `test-chat-${t.id}`;
          const playing = player.activeKey === key && player.status === "playing";
          return (
            <Bubble key={t.id} name={t.role === "assistant" ? agent.name : "You"} turn={t}>
              {t.speech && !connected && (
                <Button type="button" size="xs" variant="ghost" className="w-fit" onClick={() => (playing ? player.stop() : player.play(key, t.speech!))} aria-pressed={playing}>
                  {playing ? <Waveform active className="text-primary" /> : <Volume2 />}
                  {playing ? "Stop" : "Play"}
                </Button>
              )}
            </Bubble>
          );
        })}
        {pending && (
          <li className="flex items-center gap-2 text-xs text-muted-foreground">
            <Spinner className="size-3.5" /> {agent.name} is answering…
          </li>
        )}
      </ol>

      <div className="grid gap-2 border-t border-border p-3">
        {disabled && <Alert variant="warning">This agent is disabled by the organization owner.</Alert>}
        {notice && <Alert variant="warning">{notice}</Alert>}
        {mic.error && (
          <p role="alert" className="text-xs font-medium text-destructive">
            {mic.error}
          </p>
        )}
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send(draft);
          }}
        >
          <Input
            className="flex-1"
            value={mic.listening ? mic.partial : draft}
            onChange={(e) => setDraft(e.target.value)}
            readOnly={mic.listening}
            placeholder={mic.listening ? "Listening…" : "Ask what a customer would ask"}
            aria-label="Message"
            maxLength={2000}
            disabled={unavailable}
          />
          {mic.supported && (
            <Button
              type="button"
              size="icon"
              variant={mic.listening ? "destructive" : "outline"}
              aria-label={mic.listening ? "Stop and send" : "Speak"}
              aria-pressed={mic.listening}
              disabled={unavailable || pending || live.mic === "starting" || live.mic === "transcribing"}
              onClick={() => {
                if (live.local) return void live.toggleMic(text => void send(text));
                if (mic.listening) return mic.stop();
                player.stop();
                mic.start();
              }}
            >
              {mic.listening ? <Square className="fill-current" /> : <Mic />}
            </Button>
          )}
          <Button type="submit" size="icon" aria-label="Send" disabled={unavailable || live.mic !== "off" || mic.listening || !draft.trim()} loading={pending}>
            <Send />
          </Button>
        </form>
        {!mic.supported && <p className="text-2xs text-muted-foreground">This browser can&apos;t turn speech into text. Use Chrome, Edge or Safari to speak to the agent.</p>}
      </div>
    </Card>
  );
}

function Bubble({ name, turn: t, children }: { name: string; turn: Turn; children?: React.ReactNode }) {
  const agent = t.role === "assistant";
  return (
    <li className={cn("flex", agent ? "justify-start" : "justify-end")}>
      <div className={cn("grid max-w-[85%] gap-1.5 rounded-2xl px-3.5 py-2 text-sm shadow-xs", agent ? "rounded-bl-sm bg-primary-soft" : "rounded-br-sm bg-muted")}>
        <p className="text-2xs font-semibold text-muted-foreground">{name}</p>
        <p className="whitespace-pre-wrap break-words">{t.content}</p>
        {!!t.sources?.length && (
          <p className="flex flex-wrap items-center gap-1.5 text-2xs text-muted-foreground">
            <BookOpen className="size-3" aria-hidden /> From
            {t.sources.map((s) => (
              <Badge key={s.documentId} variant="secondary" size="sm">
                {s.title}
              </Badge>
            ))}
          </p>
        )}
        {t.handoff && <p className="text-2xs font-medium text-warning">Would hand over to a person here.</p>}
        {t.note && <p className="text-2xs text-muted-foreground">No audio: {t.note}</p>}
        {children}
      </div>
    </li>
  );
}
