import * as React from "react";
import {
  Alert,
  Button,
  FormField,
  Input,
  Label,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
  cn,
} from "@wavenexa/ui";
import { FileAudio, Globe2, Lock, Mic, Pencil, RotateCcw, Trash2, Users } from "lucide-react";
import { formatDateTime, formatBytes, KeyValue } from "@/shared/views/components/display";
import { useConfirm } from "@/shared/views/components/confirm-dialog";
import { MemberMultiPicker } from "@/shared/views/components/member-picker";
import { ErrorState } from "@/shared/views/components/states";
import { useCan, useOrg } from "@/shared/services/hooks/use-organization";
import { useIsOwner } from "@/features/voice-platform/sectors/services/api";
import { DisabledBadge, useToggleEnabled } from "@/features/voice-platform/sectors/views/components/enabled-control";
import { useAuth } from "@/controllers/providers/auth-provider";
import { ChoiceGroup } from "@/features/voice-platform/shared/views/components/controls";
import { useVoiceOptions, VoicePicker } from "@/features/voice-platform/shared/views/components/pickers";
import { PreviewButton } from "@/features/voice-platform/shared/views/components/speech";
import { DemoPill, VoiceAvatar } from "@/features/voice-platform/shared/views/components/visuals";
import { languageName } from "@/features/voice-platform/shared/models/constants";
import { formatDuration, formatDurationShort } from "@/features/voice-platform/shared/services/utils/format";
import type { Voice, VoiceClone } from "@/features/voice-platform/shared/models/types";
import { useClone, useCloneMutations, useCloningCapabilities } from "@/features/voice-platform/cloning/services/api";
import { CloneProgress, CloneStatusBadge, QualityRing, StageTimeline, VisibilityLabel, qualityLabel } from "./clone-parts";

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="grid gap-3 border-t border-border px-5 py-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

const COMPARE_TEXT = "Thanks for calling. I can help you with your order, billing or anything else today.";

/** Side-by-side preview of the clone and another library voice, plus an attribute table. */
function VoiceComparison({ clone, voices }: { clone: VoiceClone; voices: Voice[] }) {
  const [otherId, setOtherId] = React.useState<string | null>(null);
  const [text, setText] = React.useState(COMPARE_TEXT);
  const mine = voices.find((v) => v.id === clone.voiceId);
  const other = voices.find((v) => v.id === otherId);
  const filter = React.useCallback((v: Voice) => v.id !== clone.voiceId, [clone.voiceId]);
  const rows: { label: string; get: (v: Voice) => React.ReactNode }[] = [
    { label: "Language", get: (v) => languageName(v.language) },
    { label: "Gender", get: (v) => <span className="capitalize">{v.gender}</span> },
    { label: "Accent", get: (v) => v.accent },
    { label: "Style", get: (v) => v.speakingStyle },
    { label: "Category", get: (v) => <span className="capitalize">{v.category}</span> },
    { label: "Quality", get: (v) => <span className="capitalize">{v.quality}</span> },
    { label: "Provider", get: (v) => v.providerKey },
    { label: "Real audio", get: (v) => (v.synced ? "Yes" : <DemoPill>Demo</DemoPill>) },
  ];
  if (!clone.voiceId) return null;
  return (
    <div className="grid gap-3">
      <FormField label="Compare with">
        <VoicePicker value={otherId} onChange={setOtherId} filter={filter} placeholder="Choose a voice to compare" />
      </FormField>
      <FormField label="Text for both previews">
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={500} />
      </FormField>
      <div className="grid grid-cols-2 gap-2">
        {[mine, other].map((v, i) => (
          <div key={i} className={cn("grid min-w-0 gap-2 rounded-xl border p-3", i === 0 ? "border-primary/40 bg-primary/5" : "border-border")}>
            {v ? (
              <>
                <div className="flex min-w-0 items-center gap-2">
                  <VoiceAvatar name={v.name} gender={v.gender} size="sm" />
                  <span className="truncate text-sm font-semibold">{v.name}</span>
                </div>
                <PreviewButton id={`compare-${i}-${v.id}`} request={{ voiceId: v.id, text: text.trim() || COMPARE_TEXT }} label={i === 0 ? "Play clone" : "Play voice"} className="w-full" />
              </>
            ) : (
              <p className="py-3 text-center text-xs text-muted-foreground">{i === 0 ? "Clone voice not in the library yet" : "Pick a voice above"}</p>
            )}
          </div>
        ))}
      </div>
      {mine && other && (
        <div className="overflow-x-auto rounded-xl border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-24">Attribute</TableHead>
                <TableHead className="min-w-0">{mine.name}</TableHead>
                <TableHead className="min-w-0">{other.name}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const a = r.get(mine);
                const b = r.get(other);
                const same = typeof a === "string" && a === b;
                return (
                  <TableRow key={r.label}>
                    <TableCell className="text-xs text-muted-foreground">{r.label}</TableCell>
                    <TableCell className={cn("text-xs", !same && "font-semibold")}>{a}</TableCell>
                    <TableCell className={cn("text-xs", !same && "font-semibold")}>{b}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function PermissionsEditor({ clone, canEdit }: { clone: VoiceClone; canEdit: boolean }) {
  const { update } = useCloneMutations();
  const [visibility, setVisibility] = React.useState(clone.permissions.visibility);
  const [userIds, setUserIds] = React.useState(clone.permissions.userIds);
  const savedIds = clone.permissions.userIds.join(",");
  React.useEffect(() => {
    setVisibility(clone.permissions.visibility);
    setUserIds(savedIds ? savedIds.split(",") : []);
  }, [clone.permissions.visibility, savedIds]);
  const dirty = visibility !== clone.permissions.visibility || [...userIds].sort().join() !== [...clone.permissions.userIds].sort().join();
  if (!canEdit) return <VisibilityLabel permissions={clone.permissions} />;
  return (
    <div className="grid gap-3">
      <ChoiceGroup
        label="Visibility"
        size="sm"
        value={visibility}
        onChange={setVisibility}
        options={[
          { value: "private", label: "Only me", icon: <Lock className="size-3.5" /> },
          { value: "team", label: "Team", icon: <Users className="size-3.5" /> },
          { value: "organization", label: "Organization", icon: <Globe2 className="size-3.5" /> },
        ]}
      />
      <FormField label="Also share with">
        <MemberMultiPicker value={userIds} onChange={setUserIds} placeholder="Add people" />
      </FormField>
      {dirty && (
        <div className="flex justify-end gap-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setVisibility(clone.permissions.visibility);
              setUserIds(clone.permissions.userIds);
            }}
          >
            Reset
          </Button>
          <Button size="sm" loading={update.isPending} onClick={() => update.mutate({ id: clone.id, body: { permissions: { visibility, userIds } } })}>
            Save access
          </Button>
        </div>
      )}
    </div>
  );
}

function RenameForm({ clone, onDone }: { clone: VoiceClone; onDone: () => void }) {
  const { update } = useCloneMutations();
  const [name, setName] = React.useState(clone.name);
  const [description, setDescription] = React.useState(clone.description);
  const error = name.trim().length < 2 ? "Use at least 2 characters." : undefined;
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (error) return;
        update.mutate({ id: clone.id, body: { name: name.trim(), description: description.trim() } }, { onSuccess: onDone });
      }}
    >
      <FormField label="Name" required error={error}>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />
      </FormField>
      <FormField label="Description">
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} maxLength={500} />
      </FormField>
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="sm" loading={update.isPending} disabled={!!error}>
          Save
        </Button>
      </div>
    </form>
  );
}

/** Clone details: stages, quality, samples, preview & comparison, access, rename / retry / delete. */
export function CloneDetailSheet({ cloneId, onOpenChange }: { cloneId: string | null; onOpenChange: (open: boolean) => void }) {
  const { data: clone, isLoading, error, refetch } = useClone(cloneId);
  const caps = useCloningCapabilities();
  const voices = useVoiceOptions();
  const confirm = useConfirm();
  const { remove, retry } = useCloneMutations();
  const { permissions } = useOrg();
  const canClone = useCan("voice:clone");
  const [renaming, setRenaming] = React.useState(false);
  const meId = useAuth().user?.id ?? null;
  React.useEffect(() => setRenaming(false), [cloneId]);

  const canEdit = !!clone && canClone && (clone.canEdit ?? (clone.createdBy?.id === meId || permissions.has("voice:manage")));
  const isOwner = useIsOwner();
  const toggle = useToggleEnabled("clones");
  const voice = clone?.voiceId ? voices.data?.find((v) => v.id === clone.voiceId) : undefined;
  const total = clone ? clone.samples.reduce((s, x) => s + x.durationSec, 0) : 0;

  return (
    <Sheet open={!!cloneId} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-xl">
        {isLoading || !clone ? (
          <div className="grid gap-4 p-5" aria-busy="true">
            <SheetTitle className="sr-only">Loading clone</SheetTitle>
            {error ? (
              <ErrorState error={error} onRetry={() => void refetch()} />
            ) : (
              <>
                <Skeleton className="h-12 w-2/3" />
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-40 w-full" />
              </>
            )}
          </div>
        ) : (
          <>
            <SheetHeader className="gap-3">
              <div className="flex items-start gap-3">
                <VoiceAvatar name={clone.name} gender={voice?.gender ?? "neutral"} size="lg" />
                <div className="min-w-0 flex-1">
                  <SheetTitle className="break-words">{clone.name}</SheetTitle>
                  <SheetDescription className="line-clamp-3">{clone.description || `Voice of ${clone.consent.speakerName}`}</SheetDescription>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <CloneStatusBadge status={clone.status} />
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium capitalize text-muted-foreground">{clone.type} clone</span>
                    {caps.data?.mode === "demo" && <DemoPill>Simulated</DemoPill>}
                    {clone.department && <span className="text-xs text-muted-foreground">{clone.department.name}</span>}
                    <DisabledBadge enabled={clone.enabled} />
                  </div>
                  {isOwner && (
                    <Button size="sm" variant="outline" className="mt-2" loading={toggle.pending} onClick={() => toggle.toggle(clone)}>
                      {clone.enabled === false ? "Enable voice" : "Disable voice"}
                    </Button>
                  )}
                </div>
              </div>
              {clone.status === "READY" && clone.voiceId && (
                <div className="flex flex-wrap gap-2">
                  <PreviewButton id={`clone-detail-${clone.id}`} request={{ voiceId: clone.voiceId, text: voice?.previewText || "Hi! This is my cloned voice. How does it sound?" }} variant="primary" size="sm" />
                </div>
              )}
              {canEdit && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" leftIcon={<Pencil />} onClick={() => setRenaming((r) => !r)} aria-expanded={renaming}>
                    Rename
                  </Button>
                  {clone.status === "FAILED" && (
                    <Button size="sm" variant="outline" leftIcon={<RotateCcw />} loading={retry.isPending} onClick={() => retry.mutate({ clone })}>
                      Retry
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:bg-destructive/10"
                    leftIcon={<Trash2 />}
                    onClick={() =>
                      confirm({
                        title: `Delete ${clone.name}?`,
                        description: "The cloned voice is removed from the library" + (caps.data?.mode === "live" ? " and from the provider" : "") + ". Voice profiles must stop using it first. This can't be undone.",
                        destructive: true,
                        confirmLabel: "Delete clone",
                        onConfirm: () => remove.mutateAsync(clone).then(() => onOpenChange(false)),
                      })
                    }
                  >
                    Delete
                  </Button>
                </div>
              )}
            </SheetHeader>

            {caps.data?.mode === "demo" && (
              <div className="px-5 pb-4">
                <Alert variant="info" title="Simulated cloning">
                  The voice provider is in demo mode, so processing is simulated and previews use a stand-in voice. Add an ElevenLabs API key under Voice Providers to clone real voices.
                </Alert>
              </div>
            )}

            {renaming && canEdit && (
              <Section title="Rename">
                <RenameForm clone={clone} onDone={() => setRenaming(false)} />
              </Section>
            )}

            {clone.status === "FAILED" && clone.error && (
              <div className="px-5 pb-4">
                <Alert variant="destructive" title="Cloning failed">
                  {clone.error}
                </Alert>
              </div>
            )}

            <Section title="Progress">
              {clone.status === "PROCESSING" && <CloneProgress clone={clone} />}
              <StageTimeline clone={clone} />
            </Section>

            <Section title="Quality">
              <div className="flex items-center gap-4">
                <QualityRing score={clone.status === "PROCESSING" ? null : clone.qualityScore} size={72} />
                <div className="min-w-0">
                  <p className="font-semibold">{clone.qualityScore !== null && clone.status !== "PROCESSING" ? qualityLabel(clone.qualityScore) : "Scored when processing ends"}</p>
                  <p className="text-xs text-muted-foreground">Based on {formatDurationShort(total)} of speech in {clone.samples.length} {clone.samples.length === 1 ? "sample" : "samples"}.</p>
                </div>
              </div>
              {clone.qualityNotes.length > 0 && (
                <ul className="grid gap-1.5 text-sm">
                  {clone.qualityNotes.map((n) => (
                    <li key={n} className="flex gap-2">
                      <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
                      <span>{n}</span>
                    </li>
                  ))}
                </ul>
              )}
              <KeyValue
                items={[
                  { label: "Detected language", value: clone.detectedLanguage ? languageName(clone.detectedLanguage) : "—" },
                  { label: "Speaker", value: clone.consent.speakerName },
                  { label: "Consent", value: clone.consent.confirmed ? `Confirmed by ${clone.consent.confirmedBy?.name ?? "—"}${clone.consent.confirmedAt ? ` · ${formatDateTime(clone.consent.confirmedAt)}` : ""}` : "Not recorded" },
                  { label: "Created", value: `${clone.createdBy?.name ?? "—"} · ${formatDateTime(clone.createdAt)}` },
                  { label: "Ready", value: clone.readyAt ? formatDateTime(clone.readyAt) : "—" },
                  { label: "Provider", value: <span className="capitalize">{clone.providerKey}</span> },
                ]}
              />
            </Section>

            <Section title={`Samples (${clone.samples.length})`}>
              <ul className="grid gap-2">
                {clone.samples.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 rounded-xl border border-border p-2.5">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                      {s.source === "recording" ? <Mic className="size-4" aria-label="Recording" /> : <FileAudio className="size-4" aria-label="Upload" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{s.name}</span>
                      <span className="block text-xs text-muted-foreground tabular-nums">
                        {formatDuration(s.durationSec)} · {formatBytes(s.sizeBytes)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">Sample audio is sent to the provider for training and isn&apos;t stored on the platform.</p>
            </Section>

            {clone.status === "READY" && clone.voiceId && (
              <Section title="Voice comparison">
                <VoiceComparison clone={clone} voices={voices.data ?? []} />
              </Section>
            )}

            <Section title="Who can use it">
              {canEdit ? <PermissionsEditor clone={clone} canEdit /> : <VisibilityLabel permissions={clone.permissions} />}
              {!canEdit && <Label className="text-xs font-normal text-muted-foreground">Only the creator or a voice platform manager can change access.</Label>}
            </Section>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
