import * as React from "react";
import { Link, dynamic } from "@/shared/controllers/router";
import { Badge, Button, Card, CardDescription, CardHeader, CardTitle, Skeleton, Spinner, Stagger, StaggerItem, cn, toast } from "@wavenexa/ui";
import { motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  BookOpen,
  CheckCircle2,
  Disc3,
  Download,
  MessageSquare,
  PhoneCall,
  Play,
  Plug,
  Target,
  Wrench,
  XCircle,
} from "lucide-react";
import { ChartSkeleton } from "@/shared/views/components/lazy";
import { routes } from "@/config/routes";
import { ErrorState, formatDateTime, useCan } from "@/shared";
import {
  DEPLOYMENT_CHANNELS,
  DemoPill,
  SentimentBadge,
  VoicePage,
  Waveform,
  formatDuration,
  formatLatency,
  languageName,
  useVoiceApi,
  type AiDecision,
  type ConversationTurn,
  type VoiceConversationDetail,
} from "@/features/voice-platform/shared";
import { useConversation, useConversationPlayback } from "@/features/voice-platform/conversation/services/api";
import { intentName } from "../../services/intent-name";

import { useMutation } from "@tanstack/react-query";

function ConversationReview({ id }: { id: string }) {
  const { api } = useVoiceApi();
  const allowed = useCan("voice:create");
  const review = useMutation({
    mutationFn: () => api.post<{ summary: string; intent: string; lead: string; outcome: string }>("/conversations/" + id + "/analyze", {}),
    retry: false, gcTime: 0,
  });
  if (!allowed) return null;
  return <div className="mt-3 grid gap-2 text-sm">
    <Button type="button" size="sm" variant="outline" className="w-fit" loading={review.isPending} disabled={review.isPending}
      onClick={() => review.mutate()}>Review with DeepSeek</Button>
    {review.isError && <p role="alert">{review.error.message}</p>}
    {review.data && <div className="grid gap-1" aria-live="polite">
      <p className="font-semibold">AI review for human verification</p>
      <p>{review.data.summary}</p>
      <p>Intent &middot; {review.data.intent}</p>
      <p>Lead interest &middot; {review.data.lead}</p>
      <p>Outcome &middot; {review.data.outcome}</p>
    </div>}
  </div>;
}

const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

const DECISION_ICON: Record<AiDecision["type"], React.ComponentType<{ className?: string }>> = {
  intent: Target,
  knowledge_search: BookOpen,
  tool_call: Wrench,
  api_call: Plug,
  transfer: ArrowRightLeft,
  escalation: AlertTriangle,
  response: MessageSquare,
};
const DECISION_LABEL: Record<AiDecision["type"], string> = {
  intent: "Intent",
  knowledge_search: "Knowledge",
  tool_call: "Tool",
  api_call: "API",
  transfer: "Transfer",
  escalation: "Escalation",
  response: "Response",
};

// Recharts stays out of the page bundle: the chart is rendered client-side after hydration.
const SentimentChart = dynamic(() => import("./sentiment-chart").then((m) => m.SentimentChart), { ssr: false, loading: () => <ChartSkeleton className="h-44" /> });

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-semibold">{children}</dd>
    </div>
  );
}

function Bubble({ turn, agentName, customerName, index }: { turn: ConversationTurn; agentName: string; customerName: string; index: number }) {
  const reduce = useReducedMotion();
  const agent = turn.speaker === "agent";
  if (turn.speaker === "system")
    return (
      <li className="text-center text-xs text-muted-foreground">
        {mmss(turn.atMs)} · {turn.text}
      </li>
    );
  const tint = turn.sentiment === "negative" ? "border-destructive/30 bg-destructive/5" : turn.sentiment === "positive" ? "border-success/30 bg-success/5" : "border-border bg-muted/50";
  return (
    <motion.li
      initial={reduce ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: Math.min(index * 0.025, 0.4) }}
      className={cn("flex min-w-0", agent ? "justify-start" : "justify-end")}
    >
      <div className={cn("grid min-w-0 grid-cols-1 [overflow-wrap:anywhere] max-w-[92%] gap-1 sm:max-w-[78%]", agent ? "justify-items-start" : "justify-items-end")}>
        <div className="flex flex-wrap items-center gap-1.5 text-2xs text-muted-foreground">
          <span className="font-semibold text-foreground">{agent ? `${agentName} (AI)` : customerName}</span>
          <span className="font-mono tabular-nums">{mmss(turn.atMs)}</span>
          {agent && turn.latencyMs !== null && (
            <span className={cn("rounded-full px-1.5 py-px font-mono tabular-nums", turn.latencyMs > 1000 ? "bg-warning/15 text-warning-700 dark:text-warning" : "bg-primary/10 text-primary")} title="Response latency">
              {formatLatency(turn.latencyMs)}
            </span>
          )}
          {turn.intent && (
            <Badge variant="outline" size="sm" className="capitalize">
              {intentName(turn.intent)}
            </Badge>
          )}
        </div>
        <p className={cn("rounded-2xl border px-3.5 py-2.5 text-sm leading-relaxed break-words", agent ? "rounded-tl-md border-primary/20 bg-primary-soft/60 text-foreground" : cn("rounded-tr-md", tint))}>
          {turn.text}
          {!agent && turn.sentiment && turn.sentiment !== "neutral" && <span className="sr-only"> (sentiment {turn.sentiment})</span>}
        </p>
      </div>
    </motion.li>
  );
}

function DecisionsTimeline({ decisions }: { decisions: AiDecision[] }) {
  if (!decisions.length) return <p className="text-sm text-muted-foreground">No AI decisions recorded.</p>;
  return (
    <ol className="grid">
      {decisions.map((d, i) => {
        const Icon = DECISION_ICON[d.type] ?? MessageSquare;
        const last = i === decisions.length - 1;
        return (
          <li key={d.id} className="relative flex gap-3 pb-4">
            {!last && <span className="absolute left-[15px] top-8 h-[calc(100%-2rem)] w-px bg-border" aria-hidden />}
            <span
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-full border",
                d.type === "escalation" || d.type === "transfer" ? "border-warning/40 bg-warning/10 text-warning-700 dark:text-warning" : "border-primary/20 bg-primary/10 text-primary",
              )}
            >
              <Icon className="size-4" aria-hidden />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-semibold">{d.label}</span>
                <Badge variant="secondary" size="sm">
                  {DECISION_LABEL[d.type]}
                </Badge>
                {d.success ? <CheckCircle2 className="size-3.5 text-success" aria-label="Succeeded" /> : <XCircle className="size-3.5 text-destructive" aria-label="Failed" />}
              </div>
              <p className="break-words font-mono text-xs text-muted-foreground">{d.detail}</p>
              <p className="text-2xs text-muted-foreground">
                at {mmss(d.atMs)} · {formatLatency(d.durationMs)}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function DetailSkeleton() {
  return (
    <div className="grid gap-4" aria-busy="true" aria-label="Loading conversation">
      <Skeleton className="h-24 w-full rounded-2xl" />
      <div className="grid grid-cols-1 gap-4 @4xl/workspace:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Skeleton className="h-[28rem] w-full rounded-2xl" />
        <div className="grid gap-4">
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-56 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

function Body({ c }: { c: VoiceConversationDetail }) {
  const agentName = c.agent?.name ?? "Agent";
  const timeline = React.useMemo(() => c.sentimentTimeline.map((p) => ({ at: mmss(p.atMs), score: p.score })), [c.sentimentTimeline]);
  const channel = DEPLOYMENT_CHANNELS.find((d) => d.value === c.channel)?.label ?? c.channel;

  return (
    <>
      <Card className="relative overflow-hidden border-border bg-surface/70 backdrop-blur-md">
        <div aria-hidden className="pointer-events-none absolute -right-20 -top-20 size-56 rounded-full bg-primary/10 blur-3xl" />
        <dl className="relative grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-4">
          <Fact label="Customer">{c.customer.name}</Fact>
          <Fact label="Agent">{agentName}</Fact>
          <Fact label="Channel">{channel}</Fact>
          <Fact label="Duration">
            <span className="font-mono tabular-nums">{formatDuration(c.durationSec)}</span>
          </Fact>
          <Fact label="Language">{languageName(c.language)}</Fact>
          <Fact label="Sentiment">
            <span className="inline-flex items-center gap-1.5">
              <SentimentBadge sentiment={c.sentiment.overall} />
              <span className="text-xs tabular-nums text-muted-foreground">{c.sentiment.score > 0 ? "+" : ""}{c.sentiment.score.toFixed(2)}</span>
            </span>
          </Fact>
          <Fact label="Avg response">{formatLatency(c.avgResponseMs)}</Fact>
        </dl>
      </Card>

      <div className="grid grid-cols-1 gap-4 @4xl/workspace:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 content-start gap-4">
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>Transcript</CardTitle>
              <CardDescription>
                {c.turnCount} turns · started {formatDateTime(c.startedAt)}
                {c.status === "ACTIVE" ? " · live, updating" : ""}
              </CardDescription>
            </CardHeader>
            <ol className="grid gap-3" aria-label="Transcript">
              {c.turns.map((t, i) => (
                <Bubble key={t.id} turn={t} index={i} agentName={agentName} customerName={c.customer.name} />
              ))}
            </ol>
          </Card>
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>AI decisions</CardTitle>
              <CardDescription>Intent detection, knowledge searches, tool and API calls, escalations.</CardDescription>
            </CardHeader>
            <DecisionsTimeline decisions={c.decisions} />
          </Card>
        </div>

        <Stagger className="grid min-w-0 content-start gap-4">
          <StaggerItem>
            <Card>
              <CardHeader>
                <CardTitle>Summary</CardTitle>
              </CardHeader>
              <p className="text-sm leading-relaxed">{c.summary}</p>
              {c.agent && c.endedAt && c.turns.length > 0 && <ConversationReview key={c.id} id={c.id} />}
            </Card>
          </StaggerItem>
          {c.escalated && (
            <StaggerItem>
              <Card className="border-warning/40 bg-warning/5">
                <div className="flex items-start gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-warning/15 text-warning-700 dark:text-warning">
                    <AlertTriangle className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-bold">Escalated to a person</h3>
                    <p className="text-sm text-muted-foreground">{c.escalationReason ?? "The agent handed this conversation to a human."}</p>
                  </div>
                </div>
              </Card>
            </StaggerItem>
          )}
          <StaggerItem>
            <Card>
              <CardHeader>
                <CardTitle>Sentiment over time</CardTitle>
                <CardDescription>Customer sentiment per turn (−1 to +1).</CardDescription>
              </CardHeader>
              {timeline.length > 1 ? (
                <>
                  <SentimentChart timeline={timeline} />
                  <table className="sr-only">
                    <caption>Sentiment per customer turn</caption>
                    <tbody>
                      {timeline.map((p, i) => (
                        <tr key={i}>
                          <td>{p.at}</td>
                          <td>{p.score}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Not enough customer turns yet.</p>
              )}
            </Card>
          </StaggerItem>
          <StaggerItem>
            <Card>
              <CardHeader>
                <CardTitle>Intents</CardTitle>
              </CardHeader>
              <ul className="grid gap-3">
                {c.intents.map((i) => (
                  <li key={i.name} className="grid gap-1">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="truncate font-medium capitalize">{intentName(i.name)}</span>
                      <span className="tabular-nums text-muted-foreground">{Math.round(i.confidence * 100)}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`${intentName(i.name)} confidence`} aria-valuenow={Math.round(i.confidence * 100)} aria-valuemin={0} aria-valuemax={100}>
                      <div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${i.confidence * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          </StaggerItem>
          <StaggerItem>
            <Card>
              <CardHeader>
                <CardTitle>Entities</CardTitle>
              </CardHeader>
              {c.entities.length ? (
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
                  {c.entities.map((e, i) => (
                    <React.Fragment key={`${e.type}-${i}`}>
                      <dt className="capitalize text-muted-foreground">{e.type}</dt>
                      <dd className="truncate font-medium">{e.value}</dd>
                    </React.Fragment>
                  ))}
                </dl>
              ) : (
                <p className="text-sm text-muted-foreground">No entities extracted.</p>
              )}
            </Card>
          </StaggerItem>
        </Stagger>
      </div>
    </>
  );
}

/** One conversation: transcript, sentiment, intents, entities, AI decisions and simulated playback. */
export function ConversationDetailPage({ conversationId }: { conversationId: string }) {
  const { data, isLoading, error, refetch } = useConversation(conversationId);
  const { api } = useVoiceApi();
  const playback = useConversationPlayback();
  const playing = playback.isPlaying(conversationId);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div>
        <Button asChild variant="ghost" size="sm" leftIcon={<ArrowLeft />} className="-ml-2">
          <Link href={routes.voice.conversations}>All conversations</Link>
        </Button>
      </div>
      <VoicePage
        title={data ? data.customer.name : "Conversation"}
        icon="MessagesSquare"
        description={data ? `${data.agent?.name ?? "Agent"} · ${formatDateTime(data.startedAt)}${data.status === "ACTIVE" ? " · live now" : ""}` : undefined}
        actions={
          data ? (
            <>
              <Button size="sm" variant={playing ? "soft" : "primary"} aria-pressed={playing} onClick={() => void playback.toggle(conversationId)} disabled={!data.turns.length}>
                {playback.isLoading(conversationId) ? <Spinner className="size-3.5" /> : playing ? <Waveform active /> : <Play className="size-3.5 fill-current" />}
                {playing ? "Stop" : "Play conversation"}
              </Button>
              <Button size="sm" variant="outline" leftIcon={<Download />} onClick={() => api.download(`/conversations/${conversationId}/transcript`, `transcript-${conversationId}.txt`).catch((e: Error) => toast.error("Couldn't download the transcript", { description: e.message }))}>
                Transcript
              </Button>
              {data.callId && (
                <Button asChild size="sm" variant="outline" leftIcon={<PhoneCall />}>
                  <Link href={`${routes.voice.calls}?tab=history&call=${data.callId}`}>Call</Link>
                </Button>
              )}
              {data.recordingId && (
                <Button asChild size="sm" variant="outline" leftIcon={<Disc3 />}>
                  <Link href={`${routes.voice.recordings}?id=${data.recordingId}`}>Recording</Link>
                </Button>
              )}
            </>
          ) : undefined
        }
      >
        {data && (
          <p className="-mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <DemoPill>Simulated playback</DemoPill>
            Mock recordings have no audio: &ldquo;Play conversation&rdquo; reads the transcript with two browser voices.
          </p>
        )}
        {isLoading ? <DetailSkeleton /> : error || !data ? <ErrorState error={error} onRetry={() => refetch()} /> : <Body c={data} />}
      </VoicePage>
    </div>
  );
}
