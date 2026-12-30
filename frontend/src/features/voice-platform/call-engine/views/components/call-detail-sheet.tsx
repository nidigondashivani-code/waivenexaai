import * as React from "react";
import { Link } from "@/shared/controllers/router";
import { Badge, Button, Separator, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, Skeleton, Spinner, cn } from "@wavenexa/ui";
import { ArrowRightLeft, CalendarClock, CheckCircle2, Clock, Disc3, MessagesSquare, Phone, PhoneOff, PhoneIncoming, RotateCcw, Play, Voicemail, ArrowUpRight, Repeat } from "lucide-react";
import { routes } from "@/config/routes";
import { ErrorState, KeyValue, formatDateTime, useCan } from "@/shared";
import { CallStatusBadge, DemoPill, SentimentBadge, Waveform, formatCurrency, formatDuration, languageName } from "@/features/voice-platform/shared";
import { useConversationPlayback } from "@/features/voice-platform/conversation/services/api";
import { useCall, useCallMutations } from "@/features/voice-platform/call-engine/services/api";
import type { CallEventKind } from "@/features/voice-platform/call-engine/models/types";
import { DirectionIcon, intentLabel } from "./parts";

const EVENT_ICON: Record<CallEventKind, React.ComponentType<{ className?: string }>> = {
  scheduled: CalendarClock,
  queued: Clock,
  ringing: Phone,
  answered: PhoneIncoming,
  voicemail: Voicemail,
  transferred: ArrowRightLeft,
  ended: CheckCircle2,
  retried: Repeat,
};

/** Call detail drawer: timeline, metadata, transcript and recording links, and call actions. */
export function CallDetailSheet({ callId, onOpenChange, onTransfer }: { callId: string | null; onOpenChange: (open: boolean) => void; onTransfer: (id: string, customer: string) => void }) {
  const { data: call, isLoading, error, refetch } = useCall(callId);
  const { end, retry } = useCallMutations();
  const canCall = useCan("voice:create");
  const playback = useConversationPlayback();
  const active = call && (call.status === "IN_PROGRESS" || call.status === "RINGING" || call.status === "QUEUED");
  const canEnd = call && (active || call.status === "SCHEDULED");
  const canRetry = call && (call.status === "MISSED" || call.status === "FAILED");
  const playing = playback.isPlaying(call?.conversationId);

  return (
    <Sheet open={!!callId} onOpenChange={onOpenChange}>
      <SheetContent className="w-full max-w-full gap-0 overflow-hidden sm:max-w-lg">
        <SheetHeader className="border-b border-border pr-16">
          <SheetTitle className="flex min-w-0 items-center gap-2">
            {call && <DirectionIcon direction={call.direction} />}
            <span className="truncate">{call ? call.customer.name : "Call"}</span>
          </SheetTitle>
          <SheetDescription>{call ? `${call.direction === "inbound" ? "Inbound" : "Outbound"} call · ${call.customer.phone}` : "Loading call…"}</SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {isLoading ? (
            <div className="grid gap-3" aria-busy="true">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-40 w-full" />
            </div>
          ) : error || !call ? (
            <ErrorState error={error} onRetry={() => refetch()} />
          ) : (
            <div className="grid grid-cols-1 gap-5">
              <div className="flex flex-wrap items-center gap-2">
                <CallStatusBadge status={call.status} />
                {call.sentiment && <SentimentBadge sentiment={call.sentiment} />}
                {call.escalated && (
                  <Badge variant="warning" size="sm">
                    Escalated
                  </Badge>
                )}
              {call.attempts > 1 && (
                <Badge variant="secondary" size="sm">
                  Attempt {call.attempts}
                </Badge>
              )}
              <DemoPill>Simulated call</DemoPill>
            </div>

            {canCall && (canEnd || canRetry || active) && (
              <div className="flex flex-wrap gap-2">
                {active && (
                  <Button size="sm" variant="outline" leftIcon={<ArrowRightLeft />} onClick={() => onTransfer(call.id, call.customer.name)}>
                    Transfer
                  </Button>
                )}
                {canEnd && (
                  <Button size="sm" variant="outline" leftIcon={<PhoneOff />} loading={end.isPending} onClick={() => end.mutate(call.id)}>
                    {call.status === "SCHEDULED" ? "Cancel call" : "End call"}
                  </Button>
                )}
                {canRetry && (
                  <Button size="sm" leftIcon={<RotateCcw />} loading={retry.isPending} onClick={() => retry.mutate(call.id)}>
                    Retry call
                  </Button>
                )}
              </div>
            )}

            <section aria-labelledby="call-timeline" className="grid gap-3">
              <h3 id="call-timeline" className="text-sm font-semibold">
                Timeline
              </h3>
              <ol className="grid gap-0">
                {call.timeline.map((e, i) => {
                  const Icon = EVENT_ICON[e.kind];
                  const last = i === call.timeline.length - 1;
                  return (
                    <li key={`${e.kind}-${i}`} className="relative flex gap-3 pb-3 last:pb-0">
                      {!last && <span className="absolute left-[15px] top-8 h-[calc(100%-2rem)] w-px bg-border" aria-hidden />}
                      <span className={cn("grid size-8 shrink-0 place-items-center rounded-full border border-border bg-card", e.kind === "transferred" ? "text-warning" : e.kind === "answered" ? "text-success" : "text-primary")}>
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0 pt-1">
                        <p className="text-sm font-medium">{e.label}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatDateTime(e.at)}
                          {e.detail ? ` · ${e.detail}` : ""}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>

            <Separator />

            <section aria-labelledby="call-details" className="grid min-w-0 gap-3">
              <h3 id="call-details" className="text-sm font-semibold">Call details</h3>
              <KeyValue
                className="grid-cols-[minmax(0,36%)_minmax(0,1fr)] gap-x-3 gap-y-2.5 sm:grid-cols-[8rem_minmax(0,1fr)] [&_dd]:[overflow-wrap:anywhere]"
                items={[
                  { label: "Agent", value: call.agent?.name ?? "Unassigned" },
                  { label: "From", value: <span className="tabular-nums">{call.from}</span> },
                  { label: "To", value: <span className="tabular-nums">{call.to}</span> },
                  { label: "Language", value: languageName(call.language) },
                  { label: "Intent", value: intentLabel(call.intent) },
                  { label: "Duration", value: formatDuration(call.durationSec) },
                  { label: "Wait time", value: `${call.waitSec}s` },
                  { label: "Outcome", value: call.outcome ?? "—" },
                  ...(call.transferredTo ? [{ label: "Transferred to", value: call.transferredTo }] : []),
                  ...(call.scheduledAt ? [{ label: "Scheduled for", value: formatDateTime(call.scheduledAt) }] : []),
                  { label: "Cost", value: formatCurrency(call.cost, 4) },
                ]}
              />
            </section>

            <Separator />

            <section aria-labelledby="call-media" className="grid gap-3">
              <h3 id="call-media" className="text-sm font-semibold">
                Transcript &amp; recording
              </h3>
              {call.conversationId ? (
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline" leftIcon={<MessagesSquare />} rightIcon={<ArrowUpRight />}>
                    <Link href={routes.voice.conversation(call.conversationId)}>Open transcript</Link>
                  </Button>
                  {call.recordingId && (
                    <Button size="sm" variant="soft" aria-pressed={playing} onClick={() => void playback.toggle(call.conversationId!)}>
                      {playback.isLoading(call.conversationId) ? <Spinner className="size-3.5" /> : playing ? <Waveform active /> : <Play className="size-3.5 fill-current" />}
                      {playing ? "Stop" : "Play recording"}
                    </Button>
                  )}
                  {call.recordingId && (
                    <Button asChild size="sm" variant="ghost" leftIcon={<Disc3 />}>
                      <Link href={`${routes.voice.recordings}?id=${call.recordingId}`}>Recording</Link>
                    </Button>
                  )}
                </div>
              ) : (
                <p className="flex items-center gap-2 rounded-xl bg-muted/50 p-3 text-sm text-muted-foreground">
                  <MessagesSquare className="size-4 shrink-0" aria-hidden />
                  {active ? "The transcript appears once the call is answered." : "No transcript for this call."}
                </p>
              )}
              {call.recordingId && <p className="text-xs text-muted-foreground">Playback is simulated: the transcript is read aloud with two browser voices.</p>}
            </section>
          </div>
        )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
