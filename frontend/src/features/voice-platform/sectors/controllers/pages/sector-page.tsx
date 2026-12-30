import * as React from "react";
import { Link, usePathname, useRouter, useSearchParams } from "@/shared/controllers/router";
import { useQuery } from "@tanstack/react-query";
import { Badge, Button, Card, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Skeleton } from "@wavenexa/ui";
import { ArrowRight, BookOpen, Bot, FlaskConical, Mic, Network, Plus, Rocket, Upload } from "lucide-react";
import { routes } from "@/config/routes";
import { MountOnOpen } from "@/shared/views/components/lazy";
import { EmptyCard, ErrorState } from "@/shared/views/components/states";
import { StatWidget } from "@/shared/views/components/display";
import { useCan } from "@/shared/services/hooks/use-organization";
import {
  AGENT_TEMPLATES,
  AgentAvatarTile,
  AgentStatusBadge,
  PreviewButton,
  VoiceAvatar,
  VoicePage,
  languageName,
  useVoiceApi,
  type Paginated,
  type VoiceAgent,
  type VoiceKnowledgeSource,
  type VoiceProfile,
  type VoiceSector,
} from "@/features/voice-platform/shared";
import { TemplateIcon } from "@/features/voice-platform/agents/views/components/agent-icons";
import { UploadKnowledgeDialog } from "@/features/voice-platform/knowledge/views/components/upload-knowledge-dialog";
import { useSectors } from "@/features/voice-platform/sectors/services/api";
import { DisabledBadge } from "@/features/voice-platform/sectors/views/components/enabled-control";
import { templatesFor } from "@/features/voice-platform/sectors/models/templates";

const LISTS = { agents: "/agents", profiles: "/profiles", knowledge: "/knowledge" };

/** One department's rows of a voice list. */
function useSectorList<T>(area: keyof typeof LISTS, departmentId: string) {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key(area, "sector", departmentId),
    queryFn: () => api.get<Paginated<T>>(LISTS[area], { departmentId, page: 1, pageSize: 100, sort: "name", order: "asc" }),
  });
}

/**
 * Where an employee works after accepting an invitation: one department's agents, voices and
 * knowledge, and the way to a new agent. Owners can open any department (`?department=`).
 */
export function SectorWorkspacePage() {
  const { data, isLoading, error, refetch } = useSectors();
  const router = useRouter();
  const pathname = usePathname();
  const requested = useSearchParams().get("department");
  const items = data?.items ?? [];
  const sector =
    items.find((s) => s.id === requested) ??
    items.find((s) => s.id === data?.defaultSectorId) ??
    items.find((s) => s.agents > 0) ??
    items[0];

  return (
    <VoicePage
      title={sector ? `${sector.name} workspace` : "Sector workspace"}
      icon="Network"
      description={sector?.description || "Build, test and publish AI agents for your department. No approval needed."}
      actions={
        items.length > 1 && sector ? (
          <Select value={sector.id} onValueChange={(id) => router.replace(`${pathname}?department=${encodeURIComponent(id)}`, { scroll: false })}>
            <SelectTrigger className="w-full sm:w-56" aria-label="Department">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {items.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}{s.agents > 0 ? ` (${s.agents})` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : undefined
      }
    >
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : isLoading ? (
        <div className="grid gap-4" aria-busy="true" aria-label="Loading workspace">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      ) : !sector ? (
        <EmptyCard
          icon={<Network />}
          title={data?.everySector ? "No departments yet" : "You are not assigned to a department yet"}
          description={
            data?.everySector
              ? "Create departments such as Sales, Marketing or Support, then invite people to them."
              : "Ask your organization owner to assign you to a department. You can then build agents for it here."
          }
          action={
            data?.everySector ? (
              <Button asChild leftIcon={<Plus />}>
                <Link href={routes.departments}>Create a department</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Sector key={sector.id} sector={sector} />
      )}
    </VoicePage>
  );
}

function Sector({ sector }: { sector: VoiceSector }) {
  const agents = useSectorList<VoiceAgent>("agents", sector.id);
  const voices = useSectorList<VoiceProfile>("profiles", sector.id);
  const knowledge = useSectorList<VoiceKnowledgeSource>("knowledge", sector.id);
  const canCreate = useCan("voice:create");
  const canUpload = useCan("voice:create", "knowledge:manage");
  const [uploading, setUploading] = React.useState(false);
  const { featured, rest } = templatesFor(sector.name);
  const newAgent = (template: string) => `${routes.voice.newAgent}?template=${template}&department=${encodeURIComponent(sector.id)}`;

  return (
    <div className="grid min-w-0 grid-cols-1 gap-8">
      <div className="grid min-w-0 grid-cols-1 gap-3 min-[480px]:grid-cols-2 @4xl/workspace:grid-cols-4">
        <StatWidget label="Agents" value={sector.agents} icon={<Bot />} hint={`${sector.publishedAgents} live`} />
        <StatWidget label="Voices" value={sector.voiceProfiles} icon={<Mic />} tone="info" hint="Voice profiles" />
        <StatWidget label="Knowledge" value={sector.knowledgeSources} icon={<BookOpen />} tone="success" hint="Connected sources" />
        <StatWidget label="People" value={sector.memberCount} icon={<Network />} tone="neutral" hint="In this department" />
      </div>

      {canCreate && (
        <section aria-labelledby="sector-templates" className="grid min-w-0 grid-cols-1 gap-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="min-w-0">
              <h2 id="sector-templates" className="text-lg font-bold tracking-tight">
                Create an agent for {sector.name}
              </h2>
              <p className="text-sm text-muted-foreground">Start from a template, then give it a voice and knowledge, test it and publish it.</p>
            </div>
            <Button asChild leftIcon={<Plus />}>
              <Link href={newAgent("custom")}>New agent</Link>
            </Button>
          </div>
          <ul className="grid min-w-0 grid-cols-1 gap-2.5 min-[420px]:grid-cols-2 @2xl/workspace:grid-cols-3 @5xl/workspace:grid-cols-5">
            {[...featured, ...rest].slice(0, 5).map((value) => {
              const t = AGENT_TEMPLATES.find((x) => x.value === value)!;
              return (
                <li key={value} className="min-w-0">
                  <Link
                    href={newAgent(value)}
                    className="flex h-full min-w-0 flex-col gap-2 rounded-2xl border border-border bg-card p-3.5 shadow-xs transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
                  >
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary-soft-foreground">
                        <TemplateIcon template={value} className="size-4" />
                      </span>
                      {featured.includes(value) && (
                        <Badge variant="soft" size="sm" className="shrink-0">
                          Suggested
                        </Badge>
                      )}
                    </span>
                    <span className="text-sm font-semibold">{t.label.replace(/^AI /, "")}</span>
                    <span className="line-clamp-2 text-xs text-muted-foreground">{t.description}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <Block title="Agents" query={agents} more={{ href: routes.voice.agents, label: "All agents" }} empty={{ icon: <Bot />, title: `No ${sector.name} agents yet`, description: "Pick a template above to create the first one." }}>
        {(rows) => (
          <ul className="grid min-w-0 grid-cols-1 gap-3 @xl/workspace:grid-cols-2 @4xl/workspace:grid-cols-3">
            {rows.map((a) => (
              <li key={a.id} className="min-w-0">
                <Card padding="sm" className="h-full min-w-0 gap-3">
                  <div className="flex flex-wrap items-start gap-3">
                    <AgentAvatarTile avatar={a.avatar} name={a.name} />
                    <div className="min-w-0 flex-1">
                      <Link href={routes.voice.agent(a.id)} className="block truncate font-semibold hover:underline">
                        {a.name}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">
                        {a.role || "Voice agent"}
                        {a.createdBy ? ` · by ${a.createdBy.name}` : ""}
                      </p>
                    </div>
                    <AgentStatusBadge status={a.status} />
                  </div>
                  <DisabledBadge enabled={a.enabled} />
                  <div className="mt-auto flex flex-wrap gap-2">
                    <Button asChild size="sm" variant="outline" leftIcon={<FlaskConical />}>
                      <Link href={`${routes.voice.agent(a.id)}?step=9`}>Test</Link>
                    </Button>
                    <Button asChild size="sm" variant="ghost" leftIcon={<Rocket />}>
                      <Link href={`${routes.voice.agent(a.id)}?step=10`}>{a.status === "PUBLISHED" ? "Manage" : "Publish"}</Link>
                    </Button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </Block>

      <div className="grid min-w-0 grid-cols-1 gap-8 @3xl/workspace:grid-cols-2">
        <Block
          title="Voices"
          query={voices}
          more={{ href: routes.voice.profiles, label: "All voices" }}
          action={
            <Button asChild size="sm" variant="outline" leftIcon={<Mic />}>
              <Link href={routes.voice.cloning}>Clone a voice</Link>
            </Button>
          }
          empty={{ icon: <Mic />, title: "No voices yet", description: "Choose a library voice or clone one; you can also do it while building an agent." }}
        >
          {(rows) => (
            <Card padding="none" className="gap-0">
              <ul className="divide-y divide-border">
                {rows.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                    <VoiceAvatar name={p.voice?.name ?? p.name} gender={p.voice?.gender ?? "neutral"} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{p.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {p.voice?.name ?? "Voice removed"} · {languageName(p.language)}
                      </p>
                      <DisabledBadge enabled={p.enabled} />
                    </div>
                    <PreviewButton id={`sector-voice-${p.id}`} request={{ profileId: p.id, text: `Hello, this is ${sector.name}. How can I help you today?` }} label={`Preview ${p.name}`} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </Block>

        <Block
          title="Knowledge"
          query={knowledge}
          more={{ href: routes.voice.knowledge, label: "All sources" }}
          action={
            canUpload ? (
              <Button size="sm" variant="outline" leftIcon={<Upload />} onClick={() => setUploading(true)}>
                Add knowledge
              </Button>
            ) : undefined
          }
          empty={{ icon: <BookOpen />, title: "No knowledge yet", description: "Upload documents, FAQs, policies and product information for your agents to answer from." }}
        >
          {(rows) => (
            <Card padding="none" className="gap-0">
              <ul className="divide-y divide-border">
                {rows.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{s.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {s.itemLabel} · {s.agentIds.length} agent{s.agentIds.length === 1 ? "" : "s"}
                      </p>
                    </div>
                    <DisabledBadge enabled={s.enabled} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </Block>
      </div>

      <MountOnOpen open={uploading}>
        <UploadKnowledgeDialog open={uploading} onOpenChange={setUploading} department={{ id: sector.id, name: sector.name }} />
      </MountOnOpen>
    </div>
  );
}

function Block<T>({
  title,
  query,
  more,
  action,
  empty,
  children,
}: {
  title: string;
  query: { data?: Paginated<T>; isLoading: boolean; error: unknown; refetch: () => unknown };
  more: { href: string; label: string };
  action?: React.ReactNode;
  empty: { icon: React.ReactNode; title: string; description: string };
  children: (rows: T[]) => React.ReactNode;
}) {
  const id = React.useId();
  return (
    <section aria-labelledby={id} className="grid min-w-0 grid-cols-1 content-start gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="text-lg font-bold tracking-tight">
          {title} {query.data && <span className="text-sm font-medium tabular-nums text-muted-foreground">({query.data.total})</span>}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {action}
          <Button asChild size="sm" variant="ghost" rightIcon={<ArrowRight />}>
            <Link href={more.href}>{more.label}</Link>
          </Button>
        </div>
      </div>
      {query.error ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isLoading || !query.data ? (
        <Skeleton className="h-32 rounded-2xl" />
      ) : query.data.items.length ? (
        children(query.data.items)
      ) : (
        <EmptyCard {...empty} />
      )}
    </section>
  );
}
