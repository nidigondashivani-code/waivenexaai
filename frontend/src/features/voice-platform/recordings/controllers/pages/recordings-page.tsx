import * as React from "react";
import { useRouter, Link } from "@/shared/controllers/router";
import { Badge, Button, Card, Skeleton, Spinner, Stagger, StaggerItem, cn } from "@wavenexa/ui";
import { Clock, Disc3, Download, ExternalLink, HardDrive, Play, ShieldCheck, Trash2 } from "lucide-react";
import { routes } from "@/config/routes";
import { DataTable, EmptyCard, TimeAgo, formatBytes, formatDate, useCan, useConfirm, useIdParam, useListState, type DataTableColumn, type RowAction } from "@/shared";
import { DemoPill, VoicePage, Waveform, formatDuration, useAgentOptions, type VoiceRecording } from "@/features/voice-platform/shared";
import { useConversationPlayback } from "@/features/voice-platform/conversation/services/api";
import { useRecordingMutations, useRecordings, useRecordingsSummary } from "@/features/voice-platform/recordings/services/api";

function SummaryTile({ label, value, hint, icon: Icon, loading }: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon: React.ComponentType<{ className?: string }>; loading: boolean }) {
  return (
    <StaggerItem className="h-full">
      <Card padding="sm" className="h-full gap-2 transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-md">
        <div className="flex items-start justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
          <span className="grid size-6 place-items-center rounded-md bg-primary/10 text-primary">
            <Icon className="size-3.5" aria-hidden />
          </span>
        </div>
        {loading ? <Skeleton className="h-7 w-20" /> : <div className="text-2xl font-extrabold tracking-tight tabular-nums">{value}</div>}
        {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
      </Card>
    </StaggerItem>
  );
}

function PlayButton({ rec }: { rec: VoiceRecording }) {
  const playback = useConversationPlayback();
  const id = rec.conversationId;
  const playing = playback.isPlaying(id);
  if (!id) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <Button
      size="icon-sm"
      variant={playing ? "soft" : "outline"}
      aria-pressed={playing}
      aria-label={`${playing ? "Stop" : "Play"} recording of ${rec.customer.name} (simulated)`}
      onClick={(e) => {
        e.stopPropagation();
        void playback.toggle(id);
      }}
      className={cn(playing && "text-primary")}
    >
      {playback.isLoading(id) ? <Spinner className="size-3.5" /> : playing ? <Waveform active bars={4} /> : <Play className="size-3.5 fill-current" />}
    </Button>
  );
}

/** Call recordings: simulated playback, transcripts, retention and deletion. */
export function RecordingsPage() {
  const router = useRouter();
  const [highlight, setHighlight] = useIdParam();
  const list = useListState({ sort: "createdAt", order: "desc", pageSize: 25 });
  const { data, isLoading, isFetching, error, refetch } = useRecordings(list.query);
  const summary = useRecordingsSummary();
  const agents = useAgentOptions();
  const { remove, downloadTranscript } = useRecordingMutations();
  const confirm = useConfirm();
  const canDelete = useCan("voice:delete");
  const s = summary.data;

  // Deep link (?id=) from a call or conversation: show that recording.
  const setList = list.set;
  const applied = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (highlight && applied.current !== highlight) {
      applied.current = highlight;
      setList({ search: highlight });
    }
  }, [highlight, setList]);
  // Editing the search afterwards drops the deep link.
  const shown = React.useRef(false);
  React.useEffect(() => {
    if (!highlight) return;
    if (list.state.search === highlight) shown.current = true;
    else if (shown.current) {
      shown.current = false;
      setHighlight(null);
    }
  }, [list.state.search]); // eslint-disable-line react-hooks/exhaustive-deps

  const askDelete = (r: VoiceRecording) =>
    confirm({
      title: "Delete this recording?",
      description: `The recording of ${r.customer.name}'s call (${formatDuration(r.durationSec)}) is deleted permanently. The transcript stays with the conversation.`,
      confirmLabel: "Delete recording",
      destructive: true,
      onConfirm: () => remove.mutateAsync(r.id),
    });

  const columns: DataTableColumn<VoiceRecording>[] = [
    { id: "play", header: <span className="sr-only">Play</span>, cell: (r) => <PlayButton rec={r} />, className: "w-12" },
    {
      id: "customer",
      header: "Customer",
      cell: (r) => (
        <div className={cn("min-w-0 rounded-md", highlight === r.id && "ring-2 ring-primary/40 ring-offset-2 ring-offset-card")}>
          <div className="truncate text-sm font-semibold">{r.customer.name}</div>
          <div className="truncate text-xs tabular-nums text-muted-foreground">{r.customer.phone ?? "—"}</div>
        </div>
      ),
      className: "max-w-56",
    },
    { id: "agent", header: "Agent", cell: (r) => <span className="text-sm">{r.agent?.name ?? "—"}</span>, hideOnMobile: true },
    { id: "durationSec", header: "Duration", sortField: "durationSec", cell: (r) => <span className="font-mono text-sm tabular-nums">{formatDuration(r.durationSec)}</span> },
    { id: "sizeBytes", header: "Size", sortField: "sizeBytes", cell: (r) => <span className="text-sm tabular-nums">{formatBytes(r.sizeBytes)}</span>, hideOnMobile: true },
    { id: "createdAt", header: "Recorded", sortField: "createdAt", cell: (r) => <TimeAgo value={r.createdAt} className="whitespace-nowrap text-sm" />, hideOnMobile: true },
    { id: "retention", header: "Kept until", cell: (r) => <span className="whitespace-nowrap text-sm text-muted-foreground">{r.retentionUntil ? formatDate(r.retentionUntil) : "Forever"}</span>, hideOnMobile: true },
    {
      id: "flags",
      header: "Transcript",
      hideOnMobile: true,
      cell: (r) => (
        <div className="flex flex-wrap gap-1">
          {r.transcriptAvailable ? (
            <Badge variant="success" size="sm">
              Available
            </Badge>
          ) : (
            <Badge variant="secondary" size="sm">
              None
            </Badge>
          )}
          {r.redacted && (
            <Badge variant="info" size="sm" title="Personal data is redacted from the transcript">
              Redacted
            </Badge>
          )}
        </div>
      ),
    },
  ];

  const rowActions: RowAction<VoiceRecording>[] = [
    { label: "Download transcript", icon: <Download />, onSelect: (r) => void downloadTranscript(r.id), hidden: (r) => !r.transcriptAvailable },
    { label: "Open conversation", icon: <ExternalLink />, onSelect: (r) => r.conversationId && router.push(routes.voice.conversation(r.conversationId)), hidden: (r) => !r.conversationId },
    { label: "Delete", icon: <Trash2 />, onSelect: askDelete, destructive: true, separator: true, hidden: () => !canDelete },
  ];

  return (
    <VoicePage title="Recordings" icon="Disc3" description="Call recordings with transcripts, retention and redaction from your voice settings.">
      <Stagger className="grid grid-cols-1 gap-4 @xl/workspace:grid-cols-2 @5xl/workspace:grid-cols-4">
        <SummaryTile label="Recordings" icon={Disc3} loading={summary.isLoading} value={s?.count.toLocaleString()} hint={s ? (s.recordingEnabled ? "Recording is on" : "Recording is off") : undefined} />
        <SummaryTile label="Total minutes" icon={Clock} loading={summary.isLoading} value={s?.minutes.toLocaleString()} hint="Of recorded calls" />
        <SummaryTile label="Storage" icon={HardDrive} loading={summary.isLoading} value={s ? formatBytes(s.bytes) : null} hint={s ? `${s.format.toUpperCase()} · stereo` : undefined} />
        <SummaryTile
          label="Retention"
          icon={ShieldCheck}
          loading={summary.isLoading}
          value={s ? (s.retentionDays ? `${s.retentionDays} days` : "Forever") : null}
          hint={
            <Link href={routes.voice.settings} className="text-primary hover:underline">
              {s?.redactPii ? "PII redaction on · settings" : "Voice settings"}
            </Link>
          }
        />
      </Stagger>
      <p className="-mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <DemoPill>Simulated playback</DemoPill>
        Calls are simulated, so recordings have no audio file: play reads the transcript aloud with two browser voices.
      </p>
      <DataTable
        label="Recordings"
        columns={columns}
        rows={data?.items}
        total={data?.total}
        pageCount={data?.pageCount}
        getRowId={(r) => r.id}
        state={list.state}
        onStateChange={list.set}
        onSort={list.toggleSort}
        loading={isLoading}
        fetching={isFetching}
        error={error}
        onRetry={() => refetch()}
        searchPlaceholder="Search customer or number…"
        filters={[{ id: "agentId", label: "Agent", options: (agents.data ?? []).map((a) => ({ value: a.id, label: a.name })) }]}
        rowActions={rowActions}
        emptyState={<EmptyCard icon={<Disc3 />} title="No recordings yet" description="Recordings appear here after calls when call recording is turned on in the Call Engine." />}
      />
    </VoicePage>
  );
}
