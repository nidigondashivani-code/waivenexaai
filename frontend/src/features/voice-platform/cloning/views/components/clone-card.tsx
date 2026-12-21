import * as React from "react";
import { Card } from "@wavenexa/ui";
import { motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, Clock, FileAudio, Languages } from "lucide-react";
import { relativeTime } from "@/shared/views/components/display";
import { PreviewButton } from "@/features/voice-platform/shared/views/components/speech";
import { VoiceAvatar } from "@/features/voice-platform/shared/views/components/visuals";
import { languageName } from "@/features/voice-platform/shared/models/constants";
import { formatDurationShort } from "@/features/voice-platform/shared/services/utils/format";
import type { VoiceClone, VoiceGender } from "@/features/voice-platform/shared/models/types";
import { DisabledBadge } from "@/features/voice-platform/sectors/views/components/enabled-control";
import { CloneProgress, CloneStatusBadge, QualityRing, VisibilityLabel } from "./clone-parts";

const totalSec = (c: VoiceClone) => c.samples.reduce((s, x) => s + x.durationSec, 0);

export function CloneCard({ clone, index, gender, onOpen }: { clone: VoiceClone; index: number; gender: VoiceGender; onOpen: () => void }) {
  const reduce = useReducedMotion();
  return (
    <motion.li
      layout={!reduce}
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.25, delay: reduce ? 0 : Math.min(index, 8) * 0.04 }}
      className="min-w-0"
    >
      <Card interactive padding="md" className="group relative h-full gap-4 focus-within:ring-[3px] focus-within:ring-ring/30">
        {/* Whole-card hit area; inner controls sit above it. */}
        <button type="button" onClick={onOpen} className="absolute inset-0 z-0 rounded-2xl focus-visible:outline-none" aria-label={`Open ${clone.name} (${clone.status.toLowerCase()})`} />
        <div className="flex items-start gap-3">
          <VoiceAvatar name={clone.name} gender={gender} />
          <div className="min-w-0 flex-1">
            <h3 className="truncate font-bold leading-tight">{clone.name}</h3>
            <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{clone.description || `Voice of ${clone.consent.speakerName}`}</p>
          </div>
          <QualityRing score={clone.status === "READY" || clone.status === "FAILED" ? clone.qualityScore : null} size={46} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CloneStatusBadge status={clone.status} />
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium capitalize text-muted-foreground">{clone.type}</span>
          <VisibilityLabel permissions={clone.permissions} />
          <DisabledBadge enabled={clone.enabled} />
        </div>

        {clone.status === "PROCESSING" && <CloneProgress clone={clone} />}
        {clone.status === "FAILED" && (
          <p className="flex items-start gap-1.5 rounded-lg bg-destructive/8 px-2.5 py-2 text-xs text-danger-700 dark:text-destructive">
            <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
            <span className="line-clamp-2">{clone.error ?? "Cloning failed."}</span>
          </p>
        )}

        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
          <div className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
            <Languages className="size-3.5 shrink-0" aria-hidden />
            <dt className="sr-only">Language</dt>
            <dd className="truncate">{clone.detectedLanguage ? languageName(clone.detectedLanguage) : clone.status === "PROCESSING" ? "Detecting…" : "—"}</dd>
          </div>
          <div className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
            <FileAudio className="size-3.5 shrink-0" aria-hidden />
            <dt className="sr-only">Samples</dt>
            <dd className="truncate">
              {clone.samples.length} {clone.samples.length === 1 ? "sample" : "samples"} · {formatDurationShort(totalSec(clone))}
            </dd>
          </div>
          <div className="col-span-2 flex min-w-0 items-center gap-1.5 text-muted-foreground">
            <Clock className="size-3.5 shrink-0" aria-hidden />
            <dt className="sr-only">Created</dt>
            <dd className="truncate">
              {clone.createdBy?.name ?? "Someone"} · {relativeTime(clone.createdAt)}
            </dd>
          </div>
        </dl>

        {clone.status === "READY" && clone.voiceId && (
          <div className="pointer-events-none mt-auto flex items-center justify-between gap-2 border-t border-border pt-3 [&_button]:pointer-events-auto">
            <span className="text-xs font-medium text-success-700 dark:text-success">In your voice library</span>
            <PreviewButton className="relative z-10" id={`clone-card-${clone.id}`} request={{ voiceId: clone.voiceId, text: "Hi! This is my cloned voice. How does it sound?" }} />
          </div>
        )}
      </Card>
    </motion.li>
  );
}
