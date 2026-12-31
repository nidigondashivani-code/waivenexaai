import { transient } from "@/services/api/recovery";
import { StaleNotice } from "@/shared/views/components/recovery";
import * as React from "react";
import { Link, dynamic } from "@/shared/controllers/router";
import { MountOnOpen } from "@/shared/views/components/lazy";
import { routes } from "@/config/routes";
import {
  Alert,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
  Input,
  SearchInput,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@wavenexa/ui";
import { AnimatePresence } from "framer-motion";
import { ChevronDown, Gauge, Loader2, Mic, Pencil, Plus, SearchX, Sparkles, CheckCircle2, Trash2 } from "lucide-react";
import { StatWidget } from "@/shared/views/components/display";
import { EmptyCard, ErrorState } from "@/shared/views/components/states";
import { useCan } from "@/shared/services/hooks/use-organization";
import { useDebouncedValue } from "@/shared/services/hooks/use-debounced-value";
import { VoicePage } from "@/features/voice-platform/shared/views/components/voice-page";
import { useVoiceOptions } from "@/features/voice-platform/shared/views/components/pickers";
import type { VoiceGender } from "@/features/voice-platform/shared/models/types";
import { useClones, useCloningCapabilities } from "@/features/voice-platform/cloning/services/api";
import { CloneCard } from "@/features/voice-platform/cloning/views/components/clone-card";
import { useUnifiedVoiceMutations, useUnifiedVoices } from "@/features/voice-platform/library/services/unified-api";
import { useVoiceAgentsForPreset } from "@/features/voice-platform/voice-changer/services/api";

// Overlays are downloaded the first time they open (the create dialog carries the audio recorder).
const CloneDetailSheet = dynamic(() => import("@/features/voice-platform/cloning/views/components/clone-detail-sheet").then((m) => m.CloneDetailSheet), { loading: () => null });
const CreateCloneDialog = dynamic(() => import("@/features/voice-platform/cloning/views/components/create-clone-dialog").then((m) => m.CreateCloneDialog), { loading: () => null });

const STATUS_TABS = [
  { value: "all", label: "All" },
  { value: "READY", label: "Ready" },
  { value: "PROCESSING", label: "Processing" },
  { value: "FAILED", label: "Failed" },
] as const;

function GridSkeleton() {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Loading clones">
      {Array.from({ length: 3 }, (_, i) => (
        <li key={i}>
          <Card className="gap-4">
            <div className="flex items-center gap-3">
              <Skeleton className="size-10 rounded-full" />
              <div className="grid flex-1 gap-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-full" />
              </div>
            </div>
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-10 w-full" />
          </Card>
        </li>
      ))}
    </ul>
  );
}

export function VoiceCloningPage() {
  const canClone = useCan("voice:clone");
  const [status, setStatus] = React.useState<string>("all");
  const [search, setSearch] = React.useState("");
  const debounced = useDebouncedValue(search, 250);
  const [creating, setCreating] = React.useState(false);
  const [openId, setOpenId] = React.useState<string | null>(null);

  // Stats come from the unfiltered list; the grid from the filtered one.
  const all = useClones({});
  const filtered = useClones({ status: status === "all" ? undefined : status, search: debounced || undefined });
  const caps = useCloningCapabilities();
  const voices = useVoiceOptions();

  const items = all.data?.items ?? [];
  const ready = items.filter((c) => c.status === "READY");
  const processing = items.filter((c) => c.status === "PROCESSING").length;
  const scored = ready.filter((c) => c.qualityScore !== null);
  const avgQuality = scored.length ? Math.round(scored.reduce((s, c) => s + (c.qualityScore ?? 0), 0) / scored.length) : null;
  const genderOf = (voiceId: string | null): VoiceGender => voices.data?.find((v) => v.id === voiceId)?.gender ?? "neutral";

  const createButton = canClone ? (
    <Button leftIcon={<Plus />} onClick={() => setCreating(true)}>
      Create clone
    </Button>
  ) : null;

  return (
    <VoicePage
      title="Voice Cloning"
      icon="Mic"
      description="Clone a speaker's voice from a few minutes of audio, with recorded consent and access control. Ready clones join your voice library."
      actions={createButton}
    >
      {caps.data?.mode === "demo" && (
        <Alert
          variant="info"
          title="Cloning runs in demo mode"
          action={
            <Button asChild size="sm" variant="outline">
              <Link href={routes.voice.providers}>Voice Providers</Link>
            </Button>
          }
        >
          {caps.data.providerName ?? "The default provider"} has no API key yet, so cloning is simulated and previews use a stand-in voice. Add an ElevenLabs key under Voice Providers to clone real voices.
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-3 @xl/workspace:grid-cols-2 @5xl/workspace:grid-cols-4">
        <StatWidget label="Clones" value={all.isLoading ? "—" : items.length} icon={<Mic />} hint="Visible to you" />
        <StatWidget label="Ready" value={all.isLoading ? "—" : ready.length} icon={<CheckCircle2 />} tone="success" hint="In the voice library" />
        <StatWidget label="Processing" value={all.isLoading ? "—" : processing} icon={<Loader2 className={processing ? "animate-spin motion-reduce:animate-none" : undefined} />} tone="info" hint={processing ? "Updating live" : "Nothing in progress"} />
        <StatWidget label="Avg. quality" value={avgQuality === null ? "—" : avgQuality} icon={<Gauge />} tone="primary" progress={avgQuality ?? undefined} />
      </div>

      <CloneFromLibraryBar />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs value={status} onValueChange={setStatus} className="min-w-0">
          <TabsList aria-label="Filter by status" className="max-w-full overflow-x-auto">
            {STATUS_TABS.map((t) => (
              <TabsTrigger key={t.value} value={t.value}>
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <SearchInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search clones…" aria-label="Search clones" wrapperClassName="w-full sm:w-64" />
      </div>

      {filtered.error && filtered.data && transient(filtered.error) && <StaleNotice busy={filtered.isFetching} retry={() => filtered.refetch({ cancelRefetch: false })} />}
      {filtered.error && (!filtered.data || !transient(filtered.error)) ? (
        <ErrorState error={filtered.error} onRetry={() => void filtered.refetch()} />
      ) : filtered.isLoading ? (
        <GridSkeleton />
      ) : !filtered.data?.items.length ? (
        items.length === 0 ? (
          <EmptyCard
            icon={<Sparkles />}
            title="Clone your first voice"
            description="Upload or record 1–3 minutes of clean speech, confirm the speaker's consent, and the voice is ready to use in profiles and agents."
            action={createButton}
          />
        ) : (
          <EmptyCard icon={<SearchX />} title="No clones match" description="Try another status or search term." />
        )
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <AnimatePresence initial={false}>
            {filtered.data.items.map((c, i) => (
              <CloneCard key={c.id} clone={c} index={i} gender={genderOf(c.voiceId)} onOpen={() => setOpenId(c.id)} />
            ))}
          </AnimatePresence>
        </ul>
      )}

      <MountOnOpen open={creating}>
        <CreateCloneDialog open={creating} onOpenChange={setCreating} onCreated={(c) => setOpenId(c.id)} />
      </MountOnOpen>
      <MountOnOpen open={!!openId}>
        <CloneDetailSheet cloneId={openId} onOpenChange={(o) => !o && setOpenId(null)} />
      </MountOnOpen>
    </VoicePage>
  );
}

function CloneFromLibraryBar() {
  const voicesQuery = useUnifiedVoices({ pageSize: 100 });
  const agentsQuery = useVoiceAgentsForPreset();
  const mutations = useUnifiedVoiceMutations();
  const [sourceId, setSourceId] = React.useState("");
  const [agentIds, setAgentIds] = React.useState<string[]>([]);
  const [editingOpen, setEditingOpen] = React.useState(false);
  const [editName, setEditName] = React.useState("");
  const [editLang, setEditLang] = React.useState("en-US");

  const eligible = React.useMemo(() => {
    const all = voicesQuery.data?.items ?? [];
    return all.filter((v) => v.voiceType !== "CLONED" && v.cloneStatus !== "READY" && v.status !== "ARCHIVED");
  }, [voicesQuery.data?.items]);

  const selected = eligible.find((v) => v.id === sourceId) ?? eligible[0] ?? null;

  const openEdit = () => {
    if (!selected) return;
    setEditName(selected.voiceName);
    setEditLang(selected.language || "en-US");
    setEditingOpen(true);
  };

  return (
    <Card className="grid gap-3 p-4">
      <div>
        <h2 className="text-sm font-bold text-foreground">Clone from Voice Library</h2>
        <p className="text-xs text-muted-foreground">
          Select a source voice and optionally choose which AI Agent(s) should use the cloned voice right away.
        </p>
      </div>
      {eligible.length === 0 ? (
        <p className="text-xs text-muted-foreground">No uncloned voices available in the Voice Library.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select source voice"
            value={selected?.id ?? ""}
            onChange={(e) => setSourceId(e.target.value)}
            className="h-9 min-w-56 rounded-lg border border-input bg-background px-3 text-sm"
          >
            {eligible.map((v) => (
              <option key={v.id} value={v.id}>
                {v.voiceName} ({v.voiceType} · {v.language})
              </option>
            ))}
          </select>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" variant="outline" rightIcon={<ChevronDown className="size-3.5" />}>
                {agentIds.length === 0
                  ? "Assign to agent(s) (optional)"
                  : agentIds.length === 1
                    ? (agentsQuery.data ?? []).find((a) => a.id === agentIds[0])?.name ?? "1 agent selected"
                    : `${agentIds.length} agents selected`}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-64">
              {agentsQuery.isLoading ? (
                <div className="px-3 py-2 text-xs text-muted-foreground">Loading agents…</div>
              ) : (agentsQuery.data ?? []).length === 0 ? (
                <div className="px-3 py-2 text-xs text-muted-foreground">No AI agents found.</div>
              ) : (
                (agentsQuery.data ?? []).map((a) => {
                  const checked = agentIds.includes(a.id);
                  return (
                    <DropdownMenuCheckboxItem
                      key={a.id}
                      checked={checked}
                      onSelect={(e) => e.preventDefault()}
                      onCheckedChange={(v) =>
                        setAgentIds((prev) => (v ? [...prev, a.id] : prev.filter((id) => id !== a.id)))
                      }
                    >
                      <span className="truncate">{a.name}</span>
                    </DropdownMenuCheckboxItem>
                  );
                })
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            type="button"
            size="sm"
            leftIcon={<Sparkles className="size-3.5" />}
            loading={mutations.cloneVoice.isPending}
            disabled={!selected}
            onClick={() => selected && void mutations.cloneVoice.mutateAsync({ voice: selected, agentIds })}
          >
            Clone selected voice (15 credits)
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            leftIcon={<Pencil className="size-3.5" />}
            disabled={!selected}
            onClick={openEdit}
          >
            Edit
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            leftIcon={<Trash2 className="size-3.5 text-destructive" />}
            loading={mutations.deleteVoice.isPending}
            disabled={!selected}
            onClick={async () => {
              if (!selected) return;
              await mutations.deleteVoice.mutateAsync(selected);
              setSourceId("");
            }}
          >
            Delete
          </Button>
        </div>
      )}

      <Dialog open={editingOpen} onOpenChange={setEditingOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Edit Voice</DialogTitle>
            <DialogDescription>Rename or update language for this voice before cloning.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <Input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Voice name" />
            <Input value={editLang} onChange={(e) => setEditLang(e.target.value)} placeholder="Language (e.g. en-US)" />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditingOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              loading={mutations.updateVoice.isPending}
              disabled={!selected || !editName.trim()}
              onClick={async () => {
                if (!selected) return;
                await mutations.updateVoice.mutateAsync({
                  id: selected.id,
                  body: { voiceName: editName.trim(), language: editLang.trim() || "en-US" },
                });
                setEditingOpen(false);
              }}
            >
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
