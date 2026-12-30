import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Badge, Button, Card, Spinner, cn } from "@wavenexa/ui";
import { Activity, AlertTriangle, CheckCircle2, Gauge, MessagesSquare, Mic, Play, Square, Volume2, XCircle } from "lucide-react";
import { TimeAgo } from "@/shared/views/components/display";
import { useCan } from "@/shared/services/hooks/use-organization";
import { ChoiceGroup, Waveform, useProfileOptions, useSpeak, useVoiceApi, useVoicePlayer, type AgentTestResult, type SpeechResult, type VoiceAgent, type VoiceGender } from "@/features/voice-platform/shared";
import { useAgentMutations } from "@/features/voice-platform/agents/services/api";
import { TestChat } from "./test-chat";
import { STRESS_LEVELS, type AgentTestKind } from "@/features/voice-platform/agents/models/constants";

const KIND_LABEL: Record<AgentTestKind, string> = { voice: "Voice simulation", conversation: "Conversation simulation", stress: "Stress test" };

export function TestStatusBadge({ status }: { status: AgentTestResult["status"] }) {
  const map = { passed: ["success", "Passed", CheckCircle2], warning: ["warning", "Warning", AlertTriangle], failed: ["destructive", "Failed", XCircle] } as const;
  const [variant, label, Icon] = map[status];
  return (
    <Badge variant={variant} size="sm" className="gap-1">
      <Icon aria-hidden />
      {label}
    </Badge>
  );
}

function ResultPanel({ result }: { result: AgentTestResult }) {
  const reduce = useReducedMotion();
  return (
    <motion.div initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="grid gap-3 rounded-xl border border-border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TestStatusBadge status={result.status} />
        <span className="text-xs text-muted-foreground">
          Score <span className="font-bold tabular-nums text-foreground">{result.score}</span>/100 · <TimeAgo value={result.ranAt} />
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-2">
        {result.metrics.map((m) => (
          <div key={m.label} className="min-w-0 rounded-lg bg-card px-2.5 py-1.5 shadow-xs">
            <dt className="truncate text-2xs text-muted-foreground">{m.label}</dt>
            <dd className="truncate text-sm font-semibold tabular-nums">{m.value}</dd>
          </div>
        ))}
      </dl>
      {result.notes.length > 0 && (
        <ul className="grid gap-1 text-xs text-muted-foreground">
          {result.notes.map((n) => (
            <li key={n} className="flex gap-1.5">
              <span aria-hidden className="mt-1.5 size-1 shrink-0 rounded-full bg-current" />
              {n}
            </li>
          ))}
        </ul>
      )}
    </motion.div>
  );
}

function TestCard({ icon, title, description, children }: { icon: React.ReactNode; title: string; description: string; children: React.ReactNode }) {
  return (
    <Card className="min-w-0 gap-4 transition-shadow hover:shadow-md" padding="sm">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary-soft-foreground [&_svg]:size-4">{icon}</span>
        <div className="min-w-0">
          <h3 className="text-sm font-bold">{title}</h3>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
      </div>
      {children}
    </Card>
  );
}

export function TestingStep({ agent, canEdit }: { agent: VoiceAgent; canEdit: boolean }) {
  const reduce = useReducedMotion();
  const canTest = useCan("voice:create") && canEdit;
  const { test } = useAgentMutations();
  const [running, setRunning] = React.useState<AgentTestKind | null>(null);
  const [concurrency, setConcurrency] = React.useState<"10" | "50" | "100">("50");
  const [latest, setLatest] = React.useState<Partial<Record<AgentTestKind, AgentTestResult>>>({});
  const { speak, isLoading, isPlaying } = useSpeak();
  const { api } = useVoiceApi();
  const player = useVoicePlayer();
  const convoStopRef = React.useRef(false);
  const profiles = useProfileOptions();
  const gender: VoiceGender = profiles.data?.find((p) => p.id === agent.voiceProfileId)?.voice?.gender ?? "female";
  const customerGender: VoiceGender = gender === "female" ? "male" : "female";

  const run = (kind: AgentTestKind) => {
    setRunning(kind);
    test.mutate(
      { id: agent.id, kind, concurrency: kind === "stress" ? Number(concurrency) : undefined },
      { onSuccess: (r) => setLatest((l) => ({ ...l, [kind]: r })), onSettled: () => setRunning(null) },
    );
  };
  const resultOf = (kind: AgentTestKind) => latest[kind] ?? agent.tests.find((t) => t.kind === kind);
  const voice = resultOf("voice");
  const convo = resultOf("conversation");
  const stress = resultOf("stress");

  const playKey = `agent-convo-${agent.id}`;
  const [playingTurns, setPlayingTurns] = React.useState(false);
  const playingConvo = playingTurns || (player.activeKey === playKey && player.status !== "idle");

  React.useEffect(() => () => {
    convoStopRef.current = true;
  }, []);

  const playTurnWait = (key: string, fn: () => Promise<void> | void) =>
    new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      void Promise.resolve(fn()).catch(done);
      const timer = window.setInterval(() => {
        if (convoStopRef.current || (player.activeKey !== key && player.status === "idle")) {
          window.clearInterval(timer);
          done();
        }
      }, 200);
      window.setTimeout(() => {
        window.clearInterval(timer);
        done();
      }, 15000);
    });

  const playConversation = async () => {
    if (!convo?.transcript) return;
    if (playingConvo) {
      convoStopRef.current = true;
      player.stop();
      setPlayingTurns(false);
      return;
    }
    convoStopRef.current = false;
    setPlayingTurns(true);
    try {
      for (const turn of convo.transcript) {
        if (convoStopRef.current) break;
        if (turn.speaker === "agent" && agent.voiceProfileId) {
          try {
            const speech = await api.post<SpeechResult>("/speech", {
              profileId: agent.voiceProfileId,
              text: turn.text,
              agentId: agent.id,
            });
            if (convoStopRef.current) break;
            if (speech.mode === "provider" && speech.audioUrl) {
              await new Promise<void>((resolve) => {
                const audio = new Audio(speech.audioUrl!);
                audio.onended = () => resolve();
                audio.onerror = () => resolve();
                const stopper = window.setInterval(() => {
                  if (convoStopRef.current) {
                    audio.pause();
                    window.clearInterval(stopper);
                    resolve();
                  }
                }, 150);
                audio.play().catch(() => {
                  window.clearInterval(stopper);
                  resolve();
                });
              });
              continue;
            }
          } catch {
            /* fall back to browser turn playback below */
          }
        }
        await playTurnWait(playKey, () => {
          player.speakLines(playKey, [{ text: turn.text, gender: turn.speaker === "agent" ? gender : customerGender, language: agent.languages.primary }]);
        });
      }
    } finally {
      setPlayingTurns(false);
    }
  };

  const greetingKey = `agent-greeting-test-${agent.id}`;
  const history = [...agent.tests].sort((a, b) => b.ranAt.localeCompare(a.ranAt));

  return (
    <div className="grid gap-5">
      {canTest && <TestChat agent={agent} />}
      <div className="grid gap-4 xl:grid-cols-3">
        <TestCard icon={<Mic />} title="Voice simulation" description="Hear the greeting and check the voice, provider and first-byte latency.">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!agent.voiceProfileId || !agent.personality.greeting}
              onClick={() => void speak(greetingKey, { profileId: agent.voiceProfileId!, text: agent.personality.greeting, agentId: agent.id })}
              aria-pressed={isPlaying(greetingKey)}
            >
              {isLoading(greetingKey) ? <Spinner className="size-3.5" /> : isPlaying(greetingKey) ? <Waveform active className="text-primary" /> : <Volume2 />}
              {isPlaying(greetingKey) ? "Stop" : "Speak greeting"}
            </Button>
            <Button type="button" size="sm" onClick={() => run("voice")} loading={running === "voice"} disabled={!canTest || !!running}>
              Run voice test
            </Button>
          </div>
          {voice ? <ResultPanel result={voice} /> : <p className="text-xs text-muted-foreground">Not run yet.</p>}
        </TestCard>

        <TestCard icon={<MessagesSquare />} title="Conversation simulation" description="A simulated caller talks to the agent using its greeting, personality and knowledge.">
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={() => run("conversation")} loading={running === "conversation"} disabled={!canTest || !!running}>
              Run simulation
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={playConversation} disabled={!convo?.transcript?.length} aria-pressed={playingConvo}>
              {playingConvo ? <Square className="size-3.5 fill-current" /> : <Play className="size-3.5 fill-current" />}
              {playingConvo ? "Stop" : "Play conversation"}
            </Button>
          </div>
          {convo ? <ResultPanel result={convo} /> : <p className="text-xs text-muted-foreground">Not run yet.</p>}
        </TestCard>

        <TestCard icon={<Gauge />} title="Stress test" description="Simulate concurrent calls and watch latency and error rate.">
          <ChoiceGroup
            label="Concurrent calls"
            size="sm"
            options={STRESS_LEVELS.map((n) => ({ value: String(n) as "10" | "50" | "100", label: `${n} calls` }))}
            value={concurrency}
            onChange={setConcurrency}
          />
          <Button type="button" size="sm" className="w-fit" onClick={() => run("stress")} loading={running === "stress"} disabled={!canTest || !!running}>
            <Activity /> Run stress test
          </Button>
          {stress ? <ResultPanel result={stress} /> : <p className="text-xs text-muted-foreground">Not run yet.</p>}
        </TestCard>
      </div>

      <AnimatePresence initial={false}>
        {convo?.transcript && (
          <motion.section key={convo.ranAt} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} aria-label="Simulated conversation" className="grid gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold">Simulated conversation</h3>
              {playingConvo && <Waveform active className="text-primary" />}
            </div>
            <ol className="grid gap-2.5">
              {convo.transcript.map((t, i) => (
                <motion.li
                  key={i}
                  initial={reduce ? false : { opacity: 0, x: t.speaker === "agent" ? -8 : 8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: reduce ? 0 : i * 0.06 }}
                  className={cn("flex", t.speaker === "agent" ? "justify-start" : "justify-end")}
                >
                  <div className={cn("max-w-[85%] rounded-2xl px-3.5 py-2 text-sm shadow-xs", t.speaker === "agent" ? "rounded-bl-sm bg-primary-soft text-foreground" : "rounded-br-sm bg-muted")}>
                    <p className="mb-0.5 flex items-center gap-2 text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {t.speaker === "agent" ? agent.name : "Caller"}
                      {t.latencyMs !== undefined && <span className="font-medium normal-case tracking-normal tabular-nums">· {t.latencyMs} ms</span>}
                    </p>
                    <p className="break-words">{t.text}</p>
                  </div>
                </motion.li>
              ))}
            </ol>
          </motion.section>
        )}
      </AnimatePresence>

      <section aria-labelledby="test-history" className="grid gap-2">
        <h3 id="test-history" className="text-sm font-bold">
          History
        </h3>
        {history.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">No tests yet. Run at least one simulation before publishing.</p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {history.map((t, i) => (
              <li key={`${t.kind}-${t.ranAt}-${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                <span className="min-w-0 flex-1 font-medium">{KIND_LABEL[t.kind]}</span>
                <span className="truncate text-xs text-muted-foreground">{t.metrics[0] ? `${t.metrics[0].label}: ${t.metrics[0].value}` : ""}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{t.score}/100</span>
                <TestStatusBadge status={t.status} />
                <span className="w-full text-xs text-muted-foreground sm:w-auto">
                  <TimeAgo value={t.ranAt} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
