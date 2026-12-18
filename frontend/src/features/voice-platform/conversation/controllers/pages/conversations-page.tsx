import { intentName } from "../../services/intent-name";
import * as React from "react";
import { useRouter } from "@/shared/controllers/router";
import { Badge, SimpleTooltip } from "@wavenexa/ui";
import { AlertTriangle, ExternalLink, Globe, Phone } from "lucide-react";
import { routes } from "@/config/routes";
import { DataTable, EmptyCard, TimeAgo, useListState, type DataTableColumn } from "@/shared";
import { DEPLOYMENT_CHANNELS, SentimentBadge, VoicePage, formatDuration, useAgentOptions, type VoiceConversation } from "@/features/voice-platform/shared";
import { useConversations } from "@/features/voice-platform/conversation/services/api";

const SENTIMENTS = [
  { value: "positive", label: "Positive" },
  { value: "neutral", label: "Neutral" },
  { value: "negative", label: "Negative" },
];
const STATUSES = [
  { value: "ACTIVE", label: "Live" },
  { value: "ENDED", label: "Ended" },
  { value: "ESCALATED", label: "Escalated" },
];


function StatusChip({ c }: { c: VoiceConversation }) {
  if (c.status === "ACTIVE")
    return (
      <Badge variant="success" size="sm" className="gap-1.5">
        <span className="relative inline-flex size-1.5" aria-hidden>
          <span className="absolute inset-0 animate-ping rounded-full bg-current opacity-60" />
          <span className="relative size-1.5 rounded-full bg-current" />
        </span>
        Live
      </Badge>
    );
  return null;
}

/** Conversation history across every voice agent and channel. */
export function ConversationsPage() {
  const router = useRouter();
  const list = useListState({ sort: "startedAt", order: "desc", pageSize: 25 });
  const { data, isLoading, isFetching, error, refetch } = useConversations(list.query);
  const agents = useAgentOptions();

  const columns: DataTableColumn<VoiceConversation>[] = [
    {
      id: "customer",
      header: "Customer",
      cell: (c) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            {c.channel === "phone" ? <Phone className="size-4" aria-hidden /> : <Globe className="size-4" aria-hidden />}
            <span className="sr-only">{c.channel}</span>
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-semibold">{c.customer.name}</span>
              <StatusChip c={c} />
            </div>
            <div className="truncate text-xs text-muted-foreground">{c.customer.phone ?? DEPLOYMENT_CHANNELS.find((d) => d.value === c.channel)?.label}</div>
          </div>
        </div>
      ),
      className: "max-w-60",
    },
    { id: "agent", header: "Agent", cell: (c) => <span className="text-sm">{c.agent?.name ?? "—"}</span>, hideOnMobile: true },
    { id: "startedAt", header: "Started", sortField: "startedAt", cell: (c) => <TimeAgo value={c.startedAt} className="whitespace-nowrap text-sm" />, hideOnMobile: true },
    { id: "durationSec", header: "Duration", sortField: "durationSec", cell: (c) => <span className="font-mono text-sm tabular-nums">{formatDuration(c.durationSec)}</span> },
    {
      id: "sentiment",
      header: "Sentiment",
      cell: (c) => (
        <span className="inline-flex items-center gap-1.5">
          <SentimentBadge sentiment={c.sentiment.overall} />
          {c.escalated && (
            <SimpleTooltip content={c.escalationReason ?? "Escalated"}>
              <span className="text-warning" aria-label="Escalated">
                <AlertTriangle className="size-4" aria-hidden />
              </span>
            </SimpleTooltip>
          )}
        </span>
      ),
    },
    {
      id: "intents",
      header: "Top intents",
      hideOnMobile: true,
      cell: (c) => (
        <div className="flex max-w-56 flex-wrap gap-1">
          {c.intents.slice(0, 2).map((i) => (
            <Badge key={i.name} variant="secondary" size="sm" className="capitalize">
              {intentName(i.name)}
            </Badge>
          ))}
        </div>
      ),
    },
    { id: "summary", header: "Summary", hideOnMobile: true, cell: (c) => <p className="line-clamp-2 max-w-sm text-xs text-muted-foreground">{c.summary}</p> },
  ];

  return (
    <VoicePage title="AI Conversation Intelligence" icon="MessagesSquare" description="Review transcripts and summaries to understand customer intent, sentiment and agent performance.">
      <DataTable
        label="Conversations"
        columns={columns}
        rows={data?.items}
        total={data?.total}
        pageCount={data?.pageCount}
        getRowId={(c) => c.id}
        state={list.state}
        onStateChange={list.set}
        onSort={list.toggleSort}
        loading={isLoading}
        fetching={isFetching}
        error={error}
        onRetry={() => refetch()}
        searchPlaceholder="Search customer, intent or summary…"
        filters={[
          { id: "agentId", label: "Agent", options: (agents.data ?? []).map((a) => ({ value: a.id, label: a.name })) },
          { id: "sentiment", label: "Sentiment", options: SENTIMENTS },
          { id: "status", label: "Status", options: STATUSES },
          { id: "escalated", label: "Escalation", options: [{ value: "true", label: "Escalated" }, { value: "false", label: "Not escalated" }] },
          { id: "channel", label: "Channel", options: DEPLOYMENT_CHANNELS.filter((d) => d.value === "phone" || d.value === "website").map((d) => ({ value: d.value, label: d.label })) },
        ]}
        rowActions={[{ label: "Open conversation", icon: <ExternalLink />, onSelect: (c) => router.push(routes.voice.conversation(c.id)) }]}
        onRowClick={(c) => router.push(routes.voice.conversation(c.id))}
        emptyState={<EmptyCard title="No conversations yet" description="Conversations appear here when voice agents answer calls or website visitors." />}
      />
    </VoicePage>
  );
}
