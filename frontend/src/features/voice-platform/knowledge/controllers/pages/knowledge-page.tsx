import { transient } from "@/services/api/recovery";
import { StaleNotice } from "@/shared/views/components/recovery";
import type { AgentOption } from "@/features/voice-platform/shared/views/components/pickers";
import * as React from "react";
import { dynamic } from "@/shared/controllers/router";
import {
  Badge,
  Button,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconTile,
  SearchInput,
  SimpleTooltip,
  Skeleton,
  Spinner,
  cn,
} from "@wavenexa/ui";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, BookOpen, Bot, Database, Layers, Link2, MoreHorizontal, Plus, RefreshCw, Search, Trash2, Upload } from "lucide-react";
import { MountOnOpen } from "@/shared/views/components/lazy";
import { EmptyCard, ErrorState, StatWidget, TimeAgo, formatNumber, useCan, useConfirm, useDebouncedValue } from "@/shared";
import { AgentAvatarTile, KNOWLEDGE_TYPES, VoicePage, useAgentOptions, type KnowledgeSourceType, type VoiceKnowledgeSource } from "@/features/voice-platform/shared";
import { useKnowledgeMutations, useKnowledgeSources } from "@/features/voice-platform/knowledge/services/api";
import { useSectors } from "@/features/voice-platform/sectors/services/api";
import { DisabledBadge, EnabledMenuItem } from "@/features/voice-platform/sectors/views/components/enabled-control";
import { KNOWLEDGE_ICONS } from "@/features/voice-platform/knowledge/views/components/knowledge-icons";

// Overlays are downloaded the first time they open.
const AddSourceSheet = dynamic(() => import("@/features/voice-platform/knowledge/views/components/add-source-sheet").then((m) => m.AddSourceSheet), { loading: () => null });
const UploadKnowledgeDialog = dynamic(() => import("@/features/voice-platform/knowledge/views/components/upload-knowledge-dialog").then((m) => m.UploadKnowledgeDialog), { loading: () => null });
const SearchDialog = dynamic(() => import("@/features/voice-platform/knowledge/views/components/source-dialogs").then((m) => m.SearchDialog), { loading: () => null });
const ConnectAgentsDialog = dynamic(() => import("@/features/voice-platform/knowledge/views/components/source-dialogs").then((m) => m.ConnectAgentsDialog), { loading: () => null });

type Filter = KnowledgeSourceType | "all";
const typeLabel = (t: KnowledgeSourceType) => KNOWLEDGE_TYPES.find((x) => x.value === t)?.label ?? t;

function SourceStatus({ status }: { status: VoiceKnowledgeSource["status"] }) {
  const map = {
    SYNCED: { variant: "success", label: "Synced" },
    SYNCING: { variant: "info", label: "Syncing" },
    ERROR: { variant: "destructive", label: "Error" },
    PENDING: { variant: "warning", label: "Pending" },
  } as const;
  const s = map[status];
  return (
    <Badge variant={s.variant} size="sm" className="gap-1.5">
      {status === "SYNCING" ? <Spinner className="size-3" /> : <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {s.label}
    </Badge>
  );
}

function AgentStack({ ids, agents }: { ids: string[]; agents: Map<string, AgentOption> }) {
  const list = ids.map((id) => agents.get(id)).filter((a): a is AgentOption => !!a);
  if (!list.length) return <span className="text-xs text-muted-foreground">No agents connected</span>;
  const shown = list.slice(0, 4);
  return (
    <div className="flex items-center gap-2">
      <div className="flex -space-x-2">
        {shown.map((a) => (
          <SimpleTooltip key={a.id} content={a.name}>
            <span tabIndex={0} className="rounded-lg ring-2 ring-card focus-visible:outline-none focus-visible:ring-ring/40">
              <AgentAvatarTile avatar={a.avatar} name={a.name} size="sm" className="size-7 rounded-lg text-[10px]" />
            </span>
          </SimpleTooltip>
        ))}
      </div>
      <span className="truncate text-xs text-muted-foreground">
        {list.length === 1 ? list[0]!.name : `${list.length} agents`}
      </span>
    </div>
  );
}

function SourceCard({
  source,
  agents,
  index,
  onSearch,
  onConnect,
}: {
  source: VoiceKnowledgeSource;
  agents: Map<string, AgentOption>;
  index: number;
  onSearch: () => void;
  onConnect: () => void;
}) {
  const reduce = useReducedMotion();
  const { sync, remove } = useKnowledgeMutations();
  const confirm = useConfirm();
  const mine = source.canEdit !== false;
  const canCreate = useCan("voice:create") && mine;
  const canDelete = useCan("voice:delete") && mine;
  const Icon = KNOWLEDGE_ICONS[source.type];
  const syncing = (sync.isPending && sync.variables?.id === source.id) || source.status === "SYNCING";

  return (
    <motion.div layout={!reduce} initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={reduce ? undefined : { opacity: 0, scale: 0.97 }} transition={{ duration: 0.25, delay: Math.min(index, 8) * 0.04 }}>
      <Card padding="none" className="group h-full gap-0 overflow-hidden transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg">
        <div className="flex min-w-0 items-start gap-3 p-4 pb-3">
          <IconTile size="md" tone={source.status === "ERROR" ? "destructive" : "primary"}>
            <Icon aria-hidden />
          </IconTile>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-start justify-between gap-2">
              <h3 className="min-w-0 truncate font-semibold" title={source.name}>
                {source.name}
              </h3>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" className="-mr-1.5 -mt-1 shrink-0" aria-label={`Actions for ${source.name}`}>
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={onSearch} disabled={source.status === "ERROR"}>
                    <Search /> Test search
                  </DropdownMenuItem>
                  {canCreate && (
                    <>
                      <DropdownMenuItem onSelect={() => sync.mutate(source)}>
                        <RefreshCw /> Sync now
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={onConnect}>
                        <Link2 /> Connect agents
                      </DropdownMenuItem>
                    </>
                  )}
                  <EnabledMenuItem kind="knowledge" item={source} />
                  {canDelete && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() =>
                          confirm({
                            title: `Delete ${source.name}?`,
                            description:
                              source.agentIds.length > 0
                                ? `${source.agentIds.length} agent${source.agentIds.length === 1 ? " uses" : "s use"} this source. They will stop searching it immediately.`
                                : "The source and its index will be removed.",
                            confirmLabel: "Delete source",
                            destructive: true,
                            onConfirm: () => remove.mutateAsync(source),
                          })
                        }
                      >
                        <Trash2 /> Delete
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">{typeLabel(source.type)}{source.department ? ` · ${source.department.name}` : ""}</span>
              <SourceStatus status={source.status} />
              <DisabledBadge enabled={source.enabled} />
            </div>
          </div>
        </div>
        <p className="line-clamp-2 min-h-10 px-4 text-sm text-muted-foreground">{source.description || "No description."}</p>
        {source.status === "ERROR" && source.config.lastError && (
          <p className="mx-4 mt-2 flex items-start gap-1.5 rounded-lg bg-destructive/8 px-2.5 py-2 text-xs text-destructive">
            <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">{source.config.lastError}</span>
          </p>
        )}
        <dl className="mx-4 mb-3 mt-3 grid grid-cols-2 gap-2 rounded-xl bg-muted/40 p-2.5 text-xs">
          <div className="min-w-0">
            <dt className="text-muted-foreground">Indexed</dt>
            <dd className="truncate font-semibold tabular-nums">{source.itemLabel}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-muted-foreground">Last synced</dt>
            <dd className="truncate font-semibold">
              <TimeAgo value={source.lastSyncedAt} />
            </dd>
          </div>
        </dl>
        <div className="mt-auto flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3">
          <div className="min-w-0 flex-1">
            <AgentStack ids={source.agentIds} agents={agents} />
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button size="xs" variant="outline" onClick={onSearch} disabled={source.status === "ERROR"} leftIcon={<Search />}>
              Search
            </Button>
            {canCreate && (
              <Button size="xs" variant="soft" onClick={() => sync.mutate(source)} disabled={syncing} leftIcon={syncing ? <Spinner className="size-3" /> : <RefreshCw />} aria-label={`Sync ${source.name}`}>
                {syncing ? "Syncing" : "Sync"}
              </Button>
            )}
          </div>
        </div>
      </Card>
    </motion.div>
  );
}

export function VoiceKnowledgePage() {
  const { data, isLoading, isFetching, error, refetch } = useKnowledgeSources();
  const agentsQuery = useAgentOptions();
  const canCreate = useCan("voice:create");
  const [filter, setFilter] = React.useState<Filter>("all");
  const [text, setText] = React.useState("");
  const search = useDebouncedValue(text, 200);
  const [adding, setAdding] = React.useState(false);
  const canUpload = useCan("voice:create", "knowledge:manage");
  const [uploading, setUploading] = React.useState(false);
  const sectors = useSectors().data;
  // Uploads go to the person's own department; owners share with everyone here, or open a sector workspace.
  const own = sectors?.items.find((s) => s.id === sectors.defaultSectorId);
  const [searching, setSearching] = React.useState<VoiceKnowledgeSource | null>(null);
  const [connecting, setConnecting] = React.useState<VoiceKnowledgeSource | null>(null);

  const sources = React.useMemo(() => data?.items ?? [], [data]);
  const agents = React.useMemo(() => new Map((agentsQuery.data ?? []).map((a) => [a.id, a])), [agentsQuery.data]);
  const counts = React.useMemo(() => {
    const c: Partial<Record<Filter, number>> = { all: sources.length };
    for (const s of sources) c[s.type] = (c[s.type] ?? 0) + 1;
    return c;
  }, [sources]);
  const visible = sources.filter((s) => (filter === "all" || s.type === filter) && (!search.trim() || `${s.name} ${s.description}`.toLowerCase().includes(search.trim().toLowerCase())));

  const totalItems = sources.reduce((n, s) => n + s.itemCount, 0);
  const synced = sources.filter((s) => s.status === "SYNCED").length;
  const issues = sources.filter((s) => s.status === "ERROR").length;
  const connectedAgents = new Set(sources.flatMap((s) => s.agentIds)).size;

  // Keep open dialogs pointing at fresh data after mutations.
  const fresh = (s: VoiceKnowledgeSource | null) => (s ? (sources.find((x) => x.id === s.id) ?? s) : null);

  return (
    <VoicePage
      title="Knowledge"
      icon="BookOpen"
      description="Knowledge bases, documents, FAQs, policies, databases and APIs your voice agents search for grounded answers."
      actions={
        canCreate && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" leftIcon={<Plus />} onClick={() => setAdding(true)}>
              Add source
            </Button>
            {canUpload && (sectors?.everySector || own) && (
              <Button leftIcon={<Upload />} onClick={() => setUploading(true)}>
                Upload knowledge
              </Button>
            )}
          </div>
        )
      }
    >
      <div className="grid grid-cols-1 gap-3 @xl/workspace:grid-cols-2 @5xl/workspace:grid-cols-4">
        {isLoading ? (
          Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)
        ) : (
          <>
            <StatWidget label="Sources" value={sources.length} icon={<Layers />} hint={`${KNOWLEDGE_TYPES.filter((t) => counts[t.value]).length} types`} />
            <StatWidget label="Indexed items" value={formatNumber(totalItems)} icon={<Database />} tone="info" hint="Articles, docs, rows and chunks" />
            <StatWidget label="Healthy" value={`${synced}/${sources.length}`} icon={<RefreshCw />} tone={issues ? "warning" : "success"} progress={sources.length ? (synced / sources.length) * 100 : 0} hint={issues ? `${issues} need attention` : "All sources synced"} />
            <StatWidget label="Agents grounded" value={connectedAgents} icon={<Bot />} tone="neutral" hint="Agents using at least one source" />
          </>
        )}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <div className="flex min-w-0 flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div role="tablist" aria-label="Filter by type" className="-mx-1 flex min-w-0 gap-1.5 overflow-x-auto px-1 pb-1 scrollbar-thin">
            {(["all", ...KNOWLEDGE_TYPES.map((t) => t.value)] as Filter[]).map((f) => {
              const on = f === filter;
              const Icon = f === "all" ? Layers : KNOWLEDGE_ICONS[f];
              return (
                <button
                  key={f}
                  role="tab"
                  aria-selected={on}
                  onClick={() => setFilter(f)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30",
                    on ? "border-primary bg-primary text-primary-foreground shadow-sm" : "border-border bg-surface text-muted-foreground hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  <Icon className="size-3.5" aria-hidden />
                  {f === "all" ? "All" : typeLabel(f)}
                  <span className={cn("tabular-nums", on ? "opacity-80" : "opacity-60")}>{counts[f] ?? 0}</span>
                </button>
              );
            })}
          </div>
          <SearchInput value={text} onChange={(e) => setText(e.target.value)} placeholder="Search sources…" aria-label="Search sources" className="md:w-64" />
        </div>

        {error && data && transient(error) && <StaleNotice retry={() => refetch({ cancelRefetch: false })} busy={isFetching} />}
        {error && (!data || !transient(error)) ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-64 rounded-2xl" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <EmptyCard
            icon={<BookOpen />}
            title={sources.length ? "No sources match" : "No knowledge yet"}
            description={sources.length ? "Try another type or search." : "Add a help center, documents, FAQs or an API so agents answer from your own content."}
            action={
              sources.length ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setFilter("all");
                    setText("");
                  }}
                >
                  Clear filters
                </Button>
              ) : (
                canCreate && (
                  <Button leftIcon={<Plus />} onClick={() => setAdding(true)}>
                    Add source
                  </Button>
                )
              )
            }
          />
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <AnimatePresence initial={false} mode="popLayout">
              {visible.map((s, i) => (
                <SourceCard key={s.id} source={s} agents={agents} index={i} onSearch={() => setSearching(s)} onConnect={() => setConnecting(s)} />
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>

      <MountOnOpen open={adding}>
        <AddSourceSheet open={adding} onOpenChange={setAdding} defaultType={filter === "all" ? undefined : filter} />
      </MountOnOpen>
      <MountOnOpen open={uploading}>
        <UploadKnowledgeDialog open={uploading} onOpenChange={setUploading} department={own ? { id: own.id, name: own.name } : null} />
      </MountOnOpen>
      <MountOnOpen open={!!searching}>
        <SearchDialog source={searching} onClose={() => setSearching(null)} />
      </MountOnOpen>
      <MountOnOpen open={!!connecting}>
        <ConnectAgentsDialog source={fresh(connecting)} onClose={() => setConnecting(null)} />
      </MountOnOpen>
    </VoicePage>
  );
}
