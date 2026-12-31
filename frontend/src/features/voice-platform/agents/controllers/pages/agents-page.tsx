import { transient } from "@/services/api/recovery";
import { StaleNotice } from "@/shared/views/components/recovery";
import * as React from "react";
import { useRouter, Link } from "@/shared/controllers/router";
import {
  Button,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  SearchInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  cn,
  toast,
} from "@wavenexa/ui";
import { Activity, ArrowRight, Bot, Copy, FlaskConical, MoreHorizontal, Pause, Pencil, Plus, Rocket, Smile, Trash2 } from "lucide-react";
import { routes } from "@/config/routes";
import { EmptyCard, ErrorState } from "@/shared/views/components/states";
import { useConfirm } from "@/shared/views/components/confirm-dialog";
import { StatWidget } from "@/shared/views/components/display";
import { useCan } from "@/shared/services/hooks/use-organization";
import { useDebouncedValue } from "@/shared/services/hooks/use-debounced-value";
import { AgentAvatarTile, AgentStatusBadge, PreviewButton, VoicePage, AGENT_TEMPLATES, formatPercent, templateLabel, type AgentTemplate, type VoiceAgent } from "@/features/voice-platform/shared";
import { useAgentMutations, useAgents, useAgentSummary } from "@/features/voice-platform/agents/services/api";
import { AGENT_STATUSES } from "@/features/voice-platform/agents/models/constants";
import { DisabledBadge, EnabledMenuItem } from "@/features/voice-platform/sectors/views/components/enabled-control";
import { ChannelIcons, TemplateIcon } from "@/features/voice-platform/agents/views/components/agent-icons";

const ALL = "all";

export function VoiceAgentsPage() {
  const canCreate = useCan("voice:create");
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState(ALL);
  const [template, setTemplate] = React.useState(ALL);
  const [sort, setSort] = React.useState("status");
  const debounced = useDebouncedValue(search, 250);
  const [page, setPage] = React.useState(1);
  const query = {
    page,
    pageSize: 24,
    search: debounced || undefined,
    status: status === ALL ? undefined : status,
    template: template === ALL ? undefined : template,
    sort,
    order: sort === "updatedAt" ? "desc" : "asc",
  };
  const { data, isLoading, isFetching, isPlaceholderData, error, refetch } = useAgents(query);
  const filtered = !!(debounced || status !== ALL || template !== ALL);
  const needsSummary = filtered || page > 1 || !!(data && data.total > data.items.length);
  const overall = useAgentSummary(needsSummary);
  const summary = React.useMemo(() => needsSummary ? overall.data : data && summarize(data.items), [needsSummary, overall.data, data]);
  React.useEffect(() => {
    if (data && !isPlaceholderData && page > 1 && !data.items.length) setPage(Math.max(1, data.pageCount));
  }, [data, page, isPlaceholderData]);

  return (
    <VoicePage
      title="Voice Agents"
      icon="Bot"
      description="AI voice employees that answer calls, book appointments and follow up — built on your voices, knowledge and workflows."
      actions={
        canCreate ? (
          <Button asChild leftIcon={<Plus />}>
            <Link href={routes.voice.newAgent}>New agent</Link>
          </Button>
        ) : undefined
      }
    >
      {needsSummary && overall.isError ? <ErrorState error={overall.error} onRetry={() => void overall.refetch()} /> : <Summary summary={summary} />}
      {canCreate && <TemplateGallery />}

      <section aria-labelledby="agents-heading" className="grid gap-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
          <h2 id="agents-heading" className="text-lg font-bold tracking-tight">
            Your agents {data && <span className="ml-1 text-sm font-medium text-muted-foreground tabular-nums">({data.total})</span>}
          </h2>
          <div className="grid grid-cols-1 min-[375px]:grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <SearchInput
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search agents…"
              aria-label="Search agents"
              className="min-[375px]:col-span-2 sm:w-56"
            />
            <Select value={status} onValueChange={(value) => { setStatus(value); setPage(1); }}>
              <SelectTrigger className="w-full sm:w-36" aria-label="Filter by status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All statuses</SelectItem>
                {AGENT_STATUSES.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={template} onValueChange={(value) => { setTemplate(value); setPage(1); }}>
              <SelectTrigger className="w-full sm:w-48" aria-label="Filter by template">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All templates</SelectItem>
                {AGENT_TEMPLATES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={sort} onValueChange={(value) => { setSort(value); setPage(1); }}>
              <SelectTrigger className="col-span-2 w-full sm:w-40" aria-label="Sort agents">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="status">Sort: status</SelectItem>
                <SelectItem value="name">Sort: name</SelectItem>
                <SelectItem value="updatedAt">Sort: last updated</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {error && data && transient(error) && <StaleNotice retry={() => refetch({ cancelRefetch: false })} busy={isFetching} />}
        {error && (!data || !transient(error)) ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : isLoading || !data ? (
          <div className="grid grid-cols-1 gap-4 @2xl/workspace:grid-cols-2 @6xl/workspace:grid-cols-3" aria-busy="true" aria-label="Loading agents">
            {Array.from({ length: 6 }, (_, i) => (
              <Card key={i} className="gap-4">
                <div className="flex items-center gap-3">
                  <Skeleton className="size-10 rounded-xl" />
                  <div className="grid flex-1 gap-1.5">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-3 w-44" />
                  </div>
                </div>
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-14 w-full" />
              </Card>
            ))}
          </div>
        ) : data.items.length === 0 ? (
          <EmptyCard
            icon={<Bot />}
            title={filtered ? "No agents match your filters" : "No voice agents yet"}
            description={filtered ? "Try a different search or clear the filters." : "Start from a template above or build an agent from scratch."}
            action={
              filtered ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch("");
                    setStatus(ALL);
                    setTemplate(ALL);
                  }}
                >
                  Clear filters
                </Button>
              ) : canCreate ? (
                <Button asChild leftIcon={<Plus />}>
                  <Link href={routes.voice.newAgent}>New agent</Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 @2xl/workspace:grid-cols-2 @6xl/workspace:grid-cols-3">
            {data.items.map((a) => (
              <AgentCard key={a.id} agent={a} />
            ))}
          </div>
        )}
        {data && data.pageCount > 1 && (
          <nav className="flex items-center justify-end gap-3" aria-label="Agent pages" aria-busy={isPlaceholderData}>
            <Button variant="outline" disabled={page === 1 || isPlaceholderData} onClick={() => setPage(page - 1)}>Previous</Button>
            <span role="status">{isPlaceholderData ? "Loading..." : `Page ${page} of ${data.pageCount}`}</span>
            <Button variant="outline" disabled={page >= data.pageCount || isPlaceholderData} onClick={() => setPage(page + 1)}>Next</Button>
          </nav>
        )}
      </section>
    </VoicePage>
  );
}

/* ------------------------------------------------------------------ summary */

function summarize(agents: VoiceAgent[]) {
  const live = agents.filter((a) => a.status === "PUBLISHED").length;
  const callsToday = agents.reduce((n, a) => n + a.stats.callsToday, 0);
  const withCalls = agents.filter((a) => a.stats.totalCalls > 0);
  const success = withCalls.length ? withCalls.reduce((n, a) => n + a.stats.successRate, 0) / withCalls.length : 0;
  const rated = agents.filter((a) => a.stats.csat > 0);
  const csat = rated.length ? rated.reduce((n, a) => n + a.stats.csat, 0) / rated.length : 0;
  return { total: agents.length, called: withCalls.length, live, callsToday, success, csat };
}

function Summary({ summary }: { summary: ReturnType<typeof summarize> | undefined }) {
  if (!summary) {
    return (
      <div className="grid grid-cols-1 gap-3 @xl/workspace:grid-cols-2 @5xl/workspace:grid-cols-4" aria-busy="true">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-[104px] rounded-2xl" />
        ))}
      </div>
    );
  }
  const { live, total, called, callsToday, success, csat } = summary;
  const items = [
    { label: "Live agents", value: `${live}`, hint: `of ${total} agents`, icon: <Rocket /> },
    { label: "Calls today", value: callsToday.toLocaleString(), hint: "across all agents", icon: <Activity /> },
    { label: "Success rate", value: called ? formatPercent(success) : "—", hint: "completed or transferred", icon: <FlaskConical /> },
    { label: "Avg CSAT", value: csat ? csat.toFixed(1) : "—", hint: "out of 5", icon: <Smile /> },
  ];
  return (
    <div className="grid grid-cols-1 gap-3 @xl/workspace:grid-cols-2 @5xl/workspace:grid-cols-4">
      {items.map((s) => (
        <StatWidget key={s.label} label={s.label} value={s.value} icon={s.icon} hint={s.hint} />
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- templates */

const TemplateGallery = React.memo(function TemplateGallery() {
  const templates = AGENT_TEMPLATES.filter((t) => t.value !== "custom");
  return (
    <section aria-labelledby="templates-heading" className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="templates-heading" className="text-lg font-bold tracking-tight">
            Quick start
          </h2>
          <p className="text-sm text-muted-foreground">Pick a business module — role, personality and greeting are filled in for you.</p>
        </div>
        <Button asChild variant="ghost" size="sm" rightIcon={<ArrowRight />}>
          <Link href={`${routes.voice.newAgent}?template=custom`}>Start blank</Link>
        </Button>
      </div>
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {templates.map((t) => (
          <li key={t.value}>
            <Link
              href={`${routes.voice.newAgent}?template=${t.value}`}
              className="group flex h-full flex-col gap-2 rounded-2xl border border-border bg-card p-3.5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
            >
              <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary-soft-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                <TemplateIcon template={t.value} className="size-4" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{t.label.replace(/^AI /, "")}</span>
                <span className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{t.description}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
});

/* --------------------------------------------------------------------- card */

const AgentCard = React.memo(function AgentCard({ agent: a }: { agent: VoiceAgent }) {
  const router = useRouter();
  const confirm = useConfirm();
  const canCreate = useCan("voice:create");
  const mine = a.canEdit !== false;
  const canPublish = useCan("voice:publish") && mine && a.enabled !== false;
  const canDelete = useCan("voice:delete") && mine;
  const m = useAgentMutations({
    onError: (e) => {
      if (e.code !== "AGENT_NOT_READY") return false;
      const missing = (e.details as { missing?: string[] } | undefined)?.missing ?? [];
      toast.error(`${a.name} isn't ready to publish`, {
        description: missing.length ? `Missing: ${missing.join(", ")}` : undefined,
        action: { label: "Review", onClick: () => router.push(`${routes.voice.agent(a.id)}?step=10`) },
      });
      return true;
    },
  });
  const href = routes.voice.agent(a.id);
  const busy = m.publish.isPending || m.pause.isPending || m.duplicate.isPending;

  const stats = [
    { label: "Calls today", value: a.stats.callsToday.toLocaleString() },
    { label: "Success", value: a.stats.totalCalls ? formatPercent(a.stats.successRate, 0) : "—" },
    { label: "CSAT", value: a.stats.csat ? a.stats.csat.toFixed(1) : "—" },
  ];

  return (
    <article
      className={cn(
        "group relative flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg",
        busy && "opacity-70",
      )}
      aria-labelledby={`agent-${a.id}-name`}
    >
      <header className="flex items-start gap-3">
        <AgentAvatarTile avatar={a.avatar} name={a.name} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 id={`agent-${a.id}-name`} className="min-w-0 truncate text-base font-bold">
              <Link href={href} className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-[3px] focus-visible:after:ring-ring/30">
                {a.name}
              </Link>
            </h3>
            <AgentStatusBadge status={a.status} />
          </div>
          <p className="truncate text-sm text-muted-foreground">{a.role || templateLabel(a.template)}{a.department ? ` · ${a.department.name}` : ""}</p>
          <DisabledBadge enabled={a.enabled} />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" className="relative z-10 -mr-1.5 -mt-1" aria-label={`Actions for ${a.name}`}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem asChild>
              <Link href={href}>
                <Pencil /> {mine ? "Edit" : "View"}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={`${href}?step=9`}>
                <FlaskConical /> Test
              </Link>
            </DropdownMenuItem>
            {canPublish &&
              (a.status === "PUBLISHED" ? (
                <DropdownMenuItem onSelect={() => m.pause.mutate(a)}>
                  <Pause /> Pause
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem onSelect={() => m.publish.mutate(a, { onSuccess: (x) => toast.success(`${x.name} is live`, { description: `Version ${x.version} published.` }) })}>
                  <Rocket /> {a.status === "PAUSED" ? "Resume" : "Publish"}
                </DropdownMenuItem>
              ))}
            {canCreate && (
              <DropdownMenuItem onSelect={() => m.duplicate.mutate(a)}>
                <Copy /> Duplicate
              </DropdownMenuItem>
            )}
            <EnabledMenuItem kind="agents" item={a} />
            {canDelete && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={() =>
                    confirm({
                      title: `Delete ${a.name}?`,
                      description:
                        a.status === "PUBLISHED"
                          ? "This agent is live. Deleting it stops it answering on every channel immediately. Call history is kept."
                          : "The agent and its test history are removed. Call history is kept.",
                      confirmLabel: "Delete agent",
                      destructive: true,
                      typeToConfirm: a.status === "PUBLISHED" ? a.name : undefined,
                      onConfirm: () => m.remove.mutateAsync(a),
                    })
                  }
                >
                  <Trash2 /> Delete
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      {a.description && <p className="line-clamp-2 text-sm text-muted-foreground">{a.description}</p>}

      <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-muted/30 px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground">Voice</p>
          <p className="truncate text-sm font-medium">
            {a.voiceProfile ? (
              <>
                {a.voiceProfile.name}
                {a.voiceProfile.voiceName && <span className="text-muted-foreground"> · {a.voiceProfile.voiceName}</span>}
              </>
            ) : (a.personality as Record<string, unknown>)?.voiceChangerPresetName ? (
              <span>{String((a.personality as Record<string, unknown>).voiceChangerPresetName)}</span>
            ) : (
              <span className="text-muted-foreground">No voice profile yet</span>
            )}
          </p>
          {Boolean((a.personality as Record<string, unknown>)?.voiceChangerPresetName) && a.voiceProfile && (
            <p className="truncate text-[11px] text-primary">
              Preset: {String((a.personality as Record<string, unknown>).voiceChangerPresetName)}
            </p>
          )}
        </div>
        {a.voiceProfileId && a.personality.greeting && (
          <PreviewButton
            id={`agent-greeting-${a.id}`}
            request={{ profileId: a.voiceProfileId, text: a.personality.greeting, agentId: a.id }}
            label="Greeting"
            className="relative z-10 shrink-0"
          />
        )}
      </div>

      <dl className="grid grid-cols-3 gap-2 text-center">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl bg-muted/40 px-2 py-2">
            <dt className="truncate text-2xs font-medium text-muted-foreground">{s.label}</dt>
            <dd className="text-base font-bold tabular-nums">{s.value}</dd>
          </div>
        ))}
      </dl>

      <footer className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <ChannelIcons channels={a.deployment.channels} className="relative z-10" />
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <TemplateIcon template={a.template as AgentTemplate} className="size-3.5 shrink-0" />
          <span className="truncate">{a.department?.name ?? templateLabel(a.template)}</span>
          <span aria-hidden>·</span>
          <span className="shrink-0">v{a.version}</span>
        </span>
      </footer>
    </article>
  );
});
