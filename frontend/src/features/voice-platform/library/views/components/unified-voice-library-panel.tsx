import * as React from "react";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@wavenexa/ui";
import { Archive, Bot, CopyPlus, Pencil, Play, Search, Sparkles, Trash2 } from "lucide-react";
import { formatDateTime } from "@/shared";
import { formatDuration } from "@/features/voice-platform/shared/services/utils/format";
import { useVoiceAgentsForPreset } from "@/features/voice-platform/voice-changer/services/api";
import {
  useUnifiedVoiceMutations,
  useUnifiedVoices,
  type UnifiedVoiceAsset,
} from "@/features/voice-platform/library/services/unified-api";

const VOICE_TABS = ["ALL", "RECORDED", "CUSTOMIZED", "CLONED", "GENERATED", "IMPORTED"] as const;
const TAB_LABELS: Record<(typeof VOICE_TABS)[number], string> = {
  ALL: "All",
  RECORDED: "Recorded",
  CUSTOMIZED: "Customized",
  CLONED: "Cloned",
  GENERATED: "Generated",
  IMPORTED: "Imported",
};

export function UnifiedVoiceLibraryPanel({
  defaultTab = "ALL",
  title = "Organization Voice Library",
  description = "Centralized voices recorded, customized, cloned, or generated across your organization.",
}: {
  defaultTab?: (typeof VOICE_TABS)[number];
  title?: string;
  description?: string;
}) {
  const [tab, setTab] = React.useState<(typeof VOICE_TABS)[number]>(defaultTab);
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);

  const voicesQuery = useUnifiedVoices({ search: search.trim() || undefined, voiceType: tab, page, pageSize: 12 });
  const agentsQuery = useVoiceAgentsForPreset();
  const mutations = useUnifiedVoiceMutations();

  const [editing, setEditing] = React.useState<UnifiedVoiceAsset | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editLang, setEditLang] = React.useState("en-US");

  const [assigning, setAssigning] = React.useState<UnifiedVoiceAsset | null>(null);
  const [selectedAgents, setSelectedAgents] = React.useState<string[]>([]);

  const previewVoice = (v: UnifiedVoiceAsset) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(`Hello from ${v.voiceName}. Ready for your GAVOX AI calls.`);
    u.lang = v.language || "en-US";
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  };

  const openEdit = (v: UnifiedVoiceAsset) => {
    setEditing(v);
    setEditName(v.voiceName);
    setEditLang(v.language || "en-US");
  };

  const openAssign = (v: UnifiedVoiceAsset) => {
    setAssigning(v);
    setSelectedAgents(v.assignedAgentIds ?? []);
  };

  const items = voicesQuery.data?.items ?? [];
  const total = voicesQuery.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / 12));

  return (
    <Card className="grid gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-foreground">{title}</h2>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" aria-hidden />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search name, language, or creator…"
            className="pl-9"
          />
        </div>
      </div>

      <Tabs
        value={tab}
        onValueChange={(v) => {
          setTab(v as (typeof VOICE_TABS)[number]);
          setPage(1);
        }}
      >
        <TabsList className="flex flex-wrap">
          {VOICE_TABS.map((t) => (
            <TabsTrigger key={t} value={t}>
              {TAB_LABELS[t]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {voicesQuery.isLoading ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          No {tab === "ALL" ? "" : `${tab.toLowerCase()} `}voices yet. Record or upload a voice in Voice Customization to add one automatically.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[48rem] text-left text-sm">
            <thead className="border-b border-border text-xs uppercase text-muted-foreground">
              <tr>
                <th className="py-2 pr-3">Voice Name</th>
                <th className="py-2 pr-3">Voice Type</th>
                <th className="py-2 pr-3">Language</th>
                <th className="py-2 pr-3">Duration</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Created By</th>
                <th className="py-2 pr-3">Created Date</th>
                <th className="py-2 pr-3">Assigned Agents</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((v) => (
                <tr key={v.id} className="hover:bg-muted/30">
                  <td className="py-2.5 pr-3">
                    <p className="font-semibold text-foreground">{v.voiceName}</p>
                    <p className="text-[11px] text-muted-foreground">Quality {v.qualityScore}%</p>
                  </td>
                  <td className="py-2.5 pr-3">
                    <Badge variant={v.voiceType === "CLONED" ? "success" : "soft"}>{v.voiceType}</Badge>
                  </td>
                  <td className="py-2.5 pr-3 text-xs">{v.language}</td>
                  <td className="py-2.5 pr-3 text-xs tabular-nums">{v.duration > 0 ? formatDuration(v.duration) : "—"}</td>
                  <td className="py-2.5 pr-3">
                    <Badge variant={v.status === "ARCHIVED" ? "destructive" : "success"}>{v.status}</Badge>
                  </td>
                  <td className="py-2.5 pr-3 text-xs text-muted-foreground">{v.createdBy?.name || v.createdBy?.email || "System"}</td>
                  <td className="py-2.5 pr-3 text-xs text-muted-foreground">{formatDateTime(v.createdAt)}</td>
                  <td className="py-2.5 pr-3 text-xs">
                    {v.assignedAgents.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {v.assignedAgents.map((a) => (
                          <Badge key={a.id} variant="soft">{a.name}</Badge>
                        ))}
                      </div>
                    ) : (
                      <span className="text-muted-foreground">Unassigned</span>
                    )}
                  </td>
                  <td className="py-2.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button type="button" size="icon" variant="ghost" aria-label="Preview voice" onClick={() => previewVoice(v)}>
                        <Play className="size-3.5" />
                      </Button>
                      <Button type="button" size="icon" variant="ghost" aria-label="Edit voice" onClick={() => openEdit(v)}>
                        <Pencil className="size-3.5" />
                      </Button>
                      {(v.voiceType === "RECORDED" || v.voiceType === "IMPORTED") && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          leftIcon={<Sparkles className="size-3.5" />}
                          loading={mutations.cloneVoice.isPending}
                          onClick={() => void mutations.cloneVoice.mutateAsync({ voice: v })}
                        >
                          Clone
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        leftIcon={<Bot className="size-3.5" />}
                        onClick={() => openAssign(v)}
                      >
                        Assign
                      </Button>
                      {v.status !== "ARCHIVED" && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label="Archive voice"
                          onClick={() => void mutations.updateVoice.mutateAsync({ id: v.id, body: { status: "ARCHIVED" } })}
                        >
                          <Archive className="size-3.5" />
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label="Delete voice"
                        onClick={() => void mutations.deleteVoice.mutateAsync(v)}
                      >
                        <Trash2 className="size-3.5 text-destructive" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            {total} voices · Page {page} of {pages}
          </span>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}

      {/* Edit Metadata Dialog */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Edit Voice</DialogTitle>
            <DialogDescription>Update voice name and language in the central Voice Library.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <Input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Voice name" />
            <Input value={editLang} onChange={(e) => setEditLang(e.target.value)} placeholder="Language (e.g. en-US)" />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              loading={mutations.updateVoice.isPending}
              onClick={async () => {
                if (!editing) return;
                await mutations.updateVoice.mutateAsync({ id: editing.id, body: { voiceName: editName.trim(), language: editLang.trim() } });
                setEditing(null);
              }}
            >
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assign to AI Agents Dialog */}
      <Dialog open={!!assigning} onOpenChange={(o) => !o && setAssigning(null)}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Assign &ldquo;{assigning?.voiceName}&rdquo; to AI Agents</DialogTitle>
            <DialogDescription>Selected AI agents will use this voice automatically for future conversations and live calls.</DialogDescription>
          </DialogHeader>
          <div className="grid max-h-64 gap-2 overflow-y-auto">
            {(agentsQuery.data ?? []).map((a) => {
              const checked = selectedAgents.includes(a.id);
              return (
                <label key={a.id} className="flex cursor-pointer items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
                  <span className="flex items-center gap-2">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(v) =>
                        setSelectedAgents((prev) => (v ? [...prev, a.id] : prev.filter((id) => id !== a.id)))
                      }
                    />
                    <span className="font-medium">{a.name}</span>
                  </span>
                  {a.role && <span className="text-xs text-muted-foreground">{a.role}</span>}
                </label>
              );
            })}
            {(agentsQuery.data ?? []).length === 0 && (
              <p className="text-sm text-muted-foreground">No AI agents found in this organization.</p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAssigning(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              leftIcon={<CopyPlus className="size-4" />}
              loading={mutations.assignAgents.isPending}
              onClick={async () => {
                if (!assigning) return;
                await mutations.assignAgents.mutateAsync({ id: assigning.id, agentIds: selectedAgents, replaceExisting: true });
                setAssigning(null);
              }}
            >
              Save assignments
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
