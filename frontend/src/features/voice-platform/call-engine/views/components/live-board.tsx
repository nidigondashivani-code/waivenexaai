import { transient } from "@/services/api/recovery";
import { StaleNotice } from "@/shared/views/components/recovery";
import * as React from "react";
import { Badge, Button, Card, Skeleton, cn } from "@wavenexa/ui";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRightLeft, CalendarClock, ListOrdered, PhoneCall, PhoneOff, Radio } from "lucide-react";
import { ErrorState, useCan } from "@/shared";
import { languageName, type VoiceCall } from "@/features/voice-platform/shared";
import { useCallMutations, useLiveBoard, useNow } from "@/features/voice-platform/call-engine/services/api";
import { DirectionIcon, elapsed, timeFmt, untilLabel } from "./parts";

type Column = "ringing" | "inProgress" | "queued" | "scheduled";

const COLUMNS: { id: Column; title: string; icon: React.ComponentType<{ className?: string }>; tone: string; empty: string }[] = [
  { id: "ringing", title: "Ringing", icon: Radio, tone: "text-primary bg-primary/10", empty: "No calls ringing" },
  { id: "inProgress", title: "In progress", icon: PhoneCall, tone: "text-success bg-success/12", empty: "No active calls" },
  { id: "queued", title: "Queued", icon: ListOrdered, tone: "text-info bg-info/12", empty: "Queue is empty" },
  { id: "scheduled", title: "Scheduled", icon: CalendarClock, tone: "text-muted-foreground bg-muted", empty: "Nothing scheduled" },
];

/** The only part of a card that changes every second, so only it re-renders on each tick. */
function CallTimer({ call, column }: { call: VoiceCall; column: Column }) {
  const now = useNow(1000);
  const timer =
    column === "inProgress"
      ? { label: "Talking", value: elapsed(call.startedAt, now) }
      : column === "scheduled"
        ? { label: call.scheduledAt ? timeFmt.format(new Date(call.scheduledAt)) : "—", value: untilLabel(call.scheduledAt, now) }
        : { label: column === "ringing" ? "Waiting" : "In queue", value: elapsed(call.queuedAt, now) };
  return (
    <div className="shrink-0 text-right">
      <p className="font-mono text-sm font-semibold tabular-nums" aria-live={column === "inProgress" ? "off" : undefined}>
        {timer.value}
      </p>
      <p className="text-2xs text-muted-foreground">{timer.label}</p>
    </div>
  );
}

interface CardProps {
  call: VoiceCall;
  column: Column;
  canCall: boolean;
  ending: boolean;
  onOpen: (id: string) => void;
  onTransfer: (id: string, customer: string) => void;
  onEnd: (id: string) => void;
}

const LiveCallCard = React.memo(function LiveCallCard({ call, column, canCall, ending, onOpen, onTransfer, onEnd }: CardProps) {
  const reduce = useReducedMotion();
  return (
    <motion.li layout={!reduce} initial={reduce ? false : { opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.2 }} className="list-none">
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpen(call.id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpen(call.id);
          }
        }}
        aria-label={`${call.customer.name}, ${call.direction} call, open details`}
        className="group grid cursor-pointer gap-3 rounded-xl border border-border bg-card p-3 shadow-xs transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
      >
        <div className="flex min-w-0 items-start gap-2.5">
          <DirectionIcon direction={call.direction} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{call.customer.name}</p>
            <p className="truncate text-xs tabular-nums text-muted-foreground">{call.customer.phone}</p>
          </div>
          <CallTimer call={call} column={column} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="secondary" size="sm">
            {call.agent?.name ?? "Unassigned"}
          </Badge>
          <Badge variant="outline" size="sm">
            {languageName(call.language)}
          </Badge>
          {call.attempts > 1 && (
            <Badge variant="warning" size="sm">
              Attempt {call.attempts}
            </Badge>
          )}
        </div>
        {canCall && (
          <div className="flex gap-1.5">
            {column !== "scheduled" && (
              <Button
                size="xs"
                variant="outline"
                leftIcon={<ArrowRightLeft />}
                onClick={(e) => {
                  e.stopPropagation();
                  onTransfer(call.id, call.customer.name);
                }}
              >
                Transfer
              </Button>
            )}
            <Button
              size="xs"
              variant="ghost"
              className="text-destructive hover:bg-destructive/10"
              leftIcon={<PhoneOff />}
              disabled={ending}
              onClick={(e) => {
                e.stopPropagation();
                onEnd(call.id);
              }}
            >
              {column === "scheduled" ? "Cancel" : "End"}
            </Button>
          </div>
        )}
      </div>
    </motion.li>
  );
});

/** Live board: four columns that update every few seconds as simulated calls progress. */
export function LiveBoard({ onOpen, onTransfer }: { onOpen: (id: string) => void; onTransfer: (id: string, customer: string) => void }) {
  const { data, isLoading, isFetching, error, refetch } = useLiveBoard();
  const { end } = useCallMutations();
  const canCall = useCan("voice:create");
  // Stable callbacks, so cards re-render only when their own call changes.
  const latest = React.useRef({ onOpen, onTransfer, end: end.mutate });
  latest.current = { onOpen, onTransfer, end: end.mutate };
  const open = React.useCallback((id: string) => latest.current.onOpen(id), []);
  const transfer = React.useCallback((id: string, customer: string) => latest.current.onTransfer(id, customer), []);
  const endCall = React.useCallback((id: string) => latest.current.end(id), []);
  const endingId = end.isPending ? end.variables : undefined;
  if (error && (!data || !transient(error))) return <ErrorState error={error} onRetry={() => refetch()} />;
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-4">
      {error && <div className="col-span-full"><StaleNotice retry={() => refetch({ cancelRefetch: false })} busy={isFetching} /></div>}
      {COLUMNS.map((col) => {
        const calls = data?.[col.id] ?? [];
        return (
          <Card key={col.id} role="region" padding="sm" className="min-w-0 gap-3 bg-muted/30" aria-labelledby={`live-${col.id}`}>
            <div className="flex items-center gap-2">
              <span className={cn("grid size-7 place-items-center rounded-lg", col.tone)}>
                <col.icon className="size-3.5" aria-hidden />
              </span>
              <h3 id={`live-${col.id}`} className="text-sm font-bold">
                {col.title}
              </h3>
              {col.id === "inProgress" && calls.length > 0 && (
                <span className="relative inline-flex size-2" aria-hidden>
                  <span className="absolute inset-0 animate-ping rounded-full bg-success/60" />
                  <span className="relative size-2 rounded-full bg-success" />
                </span>
              )}
              <Badge variant="secondary" size="sm" className="ml-auto tabular-nums">
                {isLoading ? "…" : calls.length}
              </Badge>
            </div>
            {isLoading ? (
              <div className="grid gap-2">
                <Skeleton className="h-28 w-full rounded-xl" />
              </div>
            ) : calls.length ? (
              <ul className="grid gap-2" aria-live="polite">
                <AnimatePresence initial={false}>
                  {calls.map((c) => (
                    <LiveCallCard key={c.id} call={c} column={col.id} canCall={canCall && !error} ending={endingId === c.id} onOpen={open} onTransfer={transfer} onEnd={endCall} />
                  ))}
                </AnimatePresence>
              </ul>
            ) : (
              <p className="rounded-xl border border-dashed border-border px-3 py-8 text-center text-xs text-muted-foreground">{col.empty}</p>
            )}
          </Card>
        );
      })}
    </div>
  );
}
