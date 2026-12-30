import * as React from "react";
import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  FormField,
  Input,
  Skeleton,
  Textarea,
  cn,
} from "@wavenexa/ui";
import { motion, useReducedMotion } from "framer-motion";
import { Copy, MoreHorizontal, Plus, Save, Star, Trash2, Check } from "lucide-react";
import { SectionCard } from "@/shared/views/components/display";
import { useConfirm } from "@/shared/views/components/confirm-dialog";
import { ErrorState } from "@/shared/views/components/states";
import { useCan } from "@/shared/services/hooks/use-organization";
import type { VoiceChangerPreset, VoiceChangerSettings } from "@/features/voice-platform/shared/models/types";
import { usePresetMutations, usePresets } from "@/features/voice-platform/voice-changer/services/api";
import { useUnifiedVoiceMutations } from "@/features/voice-platform/library/services/unified-api";
import { CHANGER_TONES, PRESET_DESCRIPTION_MAX, PRESET_NAME_MAX } from "@/features/voice-platform/voice-changer/models/constants";

const same = (a: VoiceChangerSettings, b: VoiceChangerSettings) => (Object.keys(a) as (keyof VoiceChangerSettings)[]).every((k) => a[k] === b[k]);

function summary(s: VoiceChangerSettings) {
  const parts: string[] = [];
  if (s.pitch) parts.push(`${s.pitch > 0 ? "+" : ""}${s.pitch} st`);
  if (s.speed !== 1) parts.push(`${s.speed}×`);
  if (s.tone !== "neutral") parts.push(CHANGER_TONES.find((t) => t.value === s.tone)?.label ?? s.tone);
  if (s.gender !== "none") parts.push(s.gender);
  if (s.age !== "none") parts.push(s.age);
  if (s.accent) parts.push(s.accent);
  if (s.noiseReduction >= 0.6) parts.push("noise reduction");
  if (s.echoRemoval) parts.push("echo removal");
  return parts.length ? parts.join(" · ") : "Natural voice";
}

function SavePresetDialog({ open, onOpenChange, settings, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; settings: VoiceChangerSettings; onSaved: (p: VoiceChangerPreset) => void }) {
  const { create } = usePresetMutations();
  const unifiedVoices = useUnifiedVoiceMutations();
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [isDefault, setIsDefault] = React.useState(false);
  const [error, setError] = React.useState<string | undefined>();
  React.useEffect(() => {
    if (open) {
      setName("");
      setDescription("");
      setIsDefault(false);
      setError(undefined);
    }
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={(o) => !create.isPending && onOpenChange(o)}>
      <DialogContent size="sm">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim().length < 2) return setError("Use at least 2 characters.");
            create.mutate(
              { name: name.trim(), description: description.trim(), settings, isDefault },
              {
                onSuccess: (p) => {
                  const form = new FormData();
                  form.append("voiceName", p.name);
                  form.append("voiceType", "CUSTOMIZED");
                  form.append("language", "en-US");
                  void unifiedVoices.uploadVoice.mutateAsync(form).catch(() => undefined);
                  onSaved(p);
                  onOpenChange(false);
                },
                onError: (err) => {
                  if (err.code === "PRESET_EXISTS") {
                    setError(err.message);
                    return true;
                  }
                },
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Save as preset</DialogTitle>
            <DialogDescription>{summary(settings)}</DialogDescription>
          </DialogHeader>
          <FormField label="Name" required error={error}>
            <Input value={name} onChange={(e) => (setName(e.target.value), setError(undefined))} maxLength={PRESET_NAME_MAX} placeholder="e.g. Podcast host" autoFocus />
          </FormField>
          <FormField label="Description">
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} maxLength={PRESET_DESCRIPTION_MAX} placeholder="When to use it" />
          </FormField>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={isDefault} onCheckedChange={(v) => setIsDefault(v === true)} />
            Make this the default preset
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={create.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending} leftIcon={<Save />}>
              Save preset
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Saved presets: apply, save current, update, duplicate, set default, delete. */
export function PresetsPanel({ settings, activeId, onApply }: { settings: VoiceChangerSettings; activeId: string | null; onApply: (p: VoiceChangerPreset) => void }) {
  const reduce = useReducedMotion();
  const presets = usePresets();
  const m = usePresetMutations();
  const confirm = useConfirm();
  const canCreate = useCan("voice:create");
  const canDelete = useCan("voice:delete");
  const [saving, setSaving] = React.useState(false);

  // Apply the default preset once, when the page opens.
  const applied = React.useRef(false);
  React.useEffect(() => {
    if (applied.current || !presets.data) return;
    applied.current = true;
    const d = presets.data.find((p) => p.isDefault);
    if (d) onApply(d);
  }, [presets.data, onApply]);

  return (
    <SectionCard
      title="Presets"
      description="Saved voice settings for your team."
      action={
        canCreate ? (
          <Button size="sm" variant="soft" leftIcon={<Plus />} onClick={() => setSaving(true)}>
            Save current
          </Button>
        ) : undefined
      }
    >
      {presets.error ? (
        <ErrorState error={presets.error} onRetry={() => void presets.refetch()} />
      ) : presets.isLoading ? (
        <div className="grid gap-2" aria-busy="true">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      ) : !presets.data?.length ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No presets yet. Adjust the controls and save them as a preset.</p>
      ) : (
        <ul className="grid gap-2">
          {presets.data.map((p, i) => {
            const active = p.id === activeId;
            const modified = active && !same(p.settings, settings);
            return (
              <motion.li key={p.id} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduce ? 0 : i * 0.03 }}>
                <div
                  className={cn(
                    "group flex items-start gap-2 rounded-xl border p-3 transition-all duration-200",
                    active ? "border-primary bg-primary/5 ring-1 ring-primary/25" : "border-border bg-surface hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm",
                  )}
                >
                  <button type="button" onClick={() => onApply(p)} className="min-w-0 flex-1 rounded-md text-left focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30" aria-pressed={active} aria-label={`Apply preset ${p.name}`}>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-semibold">{p.name}</span>
                      {p.isDefault && (
                        <Badge variant="soft" size="sm" className="gap-1">
                          <Star className="fill-current" aria-hidden /> Default
                        </Badge>
                      )}
                      {active && !modified && <Check className="size-3.5 text-primary" aria-label="Applied" />}
                      {modified && (
                        <Badge variant="warning" size="sm">
                          Modified
                        </Badge>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">{summary(p.settings)}</span>
                  </button>
                  {(canCreate || canDelete) && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="icon-sm" variant="ghost" aria-label={`Actions for ${p.name}`}>
                          <MoreHorizontal className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {canCreate && (
                          <>
                            <DropdownMenuItem disabled={!active || !modified} onSelect={() => m.update.mutate({ id: p.id, body: { settings } })}>
                              <Save /> Update with current settings
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => m.duplicate.mutate(p)}>
                              <Copy /> Duplicate
                            </DropdownMenuItem>
                            <DropdownMenuItem disabled={p.isDefault} onSelect={() => m.makeDefault.mutate(p)}>
                              <Star /> Set as default
                            </DropdownMenuItem>
                          </>
                        )}
                        {canDelete && (
                          <>
                            {canCreate && <DropdownMenuSeparator />}
                            <DropdownMenuItem
                              variant="destructive"
                              onSelect={() =>
                                confirm({
                                  title: `Delete "${p.name}"?`,
                                  description: p.isDefault ? "This is the default preset; another preset becomes the default." : "This can't be undone.",
                                  destructive: true,
                                  onConfirm: () => m.remove.mutateAsync(p),
                                })
                              }
                            >
                              <Trash2 /> Delete
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              </motion.li>
            );
          })}
        </ul>
      )}
      <SavePresetDialog open={saving} onOpenChange={setSaving} settings={settings} onSaved={onApply} />
    </SectionCard>
  );
}
