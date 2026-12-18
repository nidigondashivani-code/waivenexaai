import * as React from "react";
import { Badge, cn } from "@wavenexa/ui";
import { motion, useReducedMotion } from "framer-motion";
import { Check, Globe2, Lock, Users, X } from "lucide-react";
import type { CloneJobStatus, VoiceClone } from "@/features/voice-platform/shared/models/types";
import { CLONE_STAGES, CLONE_STATUS_LABEL } from "@/features/voice-platform/cloning/models/constants";

export function CloneStatusBadge({ status, className }: { status: CloneJobStatus; className?: string }) {
  const variant = status === "READY" ? "success" : status === "FAILED" ? "destructive" : "info";
  return (
    <Badge variant={variant} size="sm" className={cn("gap-1.5", className)}>
      <span className={cn("size-1.5 rounded-full bg-current", status === "PROCESSING" && "animate-pulse")} aria-hidden />
      {CLONE_STATUS_LABEL[status]}
    </Badge>
  );
}

const qualityTone = (score: number) => (score >= 85 ? "text-success" : score >= 65 ? "text-info" : score >= 45 ? "text-warning" : "text-destructive");
export const qualityLabel = (score: number) => (score >= 85 ? "Excellent" : score >= 65 ? "Good" : score >= 45 ? "Fair" : "Poor");

/** Circular quality score (0–100). */
export function QualityRing({ score, size = 52, className }: { score: number | null; size?: number; className?: string }) {
  const reduce = useReducedMotion();
  const stroke = Math.max(4, Math.round(size / 11));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const value = score ?? 0;
  return (
    <div
      className={cn("relative inline-grid shrink-0 place-items-center", className)}
      style={{ width: size, height: size }}
      role="img"
      aria-label={score === null ? "Quality score pending" : `Quality score ${score} out of 100 (${qualityLabel(score)})`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-muted" />
        {score !== null && (
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            stroke="currentColor"
            className={qualityTone(value)}
            strokeDasharray={c}
            initial={reduce ? false : { strokeDashoffset: c }}
            animate={{ strokeDashoffset: c * (1 - value / 100) }}
            transition={{ duration: 0.9, ease: [0.2, 0, 0, 1] }}
          />
        )}
      </svg>
      <span className={cn("absolute text-xs font-bold tabular-nums", size >= 64 && "text-base")}>{score === null ? "—" : score}</span>
    </div>
  );
}

export function VisibilityLabel({ permissions, className }: { permissions: VoiceClone["permissions"]; className?: string }) {
  const { visibility, userIds } = permissions;
  const Icon = visibility === "private" ? Lock : visibility === "team" ? Users : Globe2;
  const label = visibility === "private" ? "Private" : visibility === "team" ? "Team" : "Organization";
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs text-muted-foreground", className)}>
      <Icon className="size-3.5" aria-hidden />
      {label}
      {userIds.length > 0 && <span>+ {userIds.length} {userIds.length === 1 ? "person" : "people"}</span>}
    </span>
  );
}

/** Processing stages: done / active / pending (or failed at the last reached stage). */
export function StageTimeline({ clone }: { clone: VoiceClone }) {
  const reduce = useReducedMotion();
  const activeIndex = clone.status === "READY" ? CLONE_STAGES.length : Math.max(0, CLONE_STAGES.indexOf(clone.stage as (typeof CLONE_STAGES)[number]));
  return (
    <ol className="grid gap-0" aria-label="Processing stages">
      {CLONE_STAGES.map((stage, i) => {
        const failed = clone.status === "FAILED" && i === (activeIndex < 0 ? CLONE_STAGES.length - 1 : activeIndex);
        const done = !failed && (i < activeIndex || clone.status === "READY");
        const active = !failed && !done && i === activeIndex && clone.status === "PROCESSING";
        const state = failed ? "failed" : done ? "done" : active ? "in progress" : "pending";
        return (
          <li key={stage} className="relative flex gap-3 pb-4 last:pb-0">
            {i < CLONE_STAGES.length - 1 && <span className={cn("absolute left-[11px] top-6 h-[calc(100%-1.25rem)] w-0.5", done ? "bg-success/60" : "bg-border")} aria-hidden />}
            <span
              className={cn(
                "relative z-10 grid size-6 shrink-0 place-items-center rounded-full border-2 text-[10px] font-bold",
                done && "border-success bg-success text-success-foreground",
                active && "border-primary bg-primary/10 text-primary",
                failed && "border-destructive bg-destructive text-destructive-foreground",
                !done && !active && !failed && "border-border bg-surface text-muted-foreground",
              )}
              aria-hidden
            >
              {done ? <Check className="size-3.5" /> : failed ? <X className="size-3.5" /> : i + 1}
              {active && !reduce && <motion.span className="absolute inset-0 rounded-full border-2 border-primary" animate={{ scale: [1, 1.5], opacity: [0.6, 0] }} transition={{ duration: 1.2, repeat: Infinity }} />}
            </span>
            <div className="min-w-0 pt-0.5">
              <p className={cn("text-sm font-medium", !done && !active && !failed && "text-muted-foreground")}>{stage}</p>
              <p className="text-xs text-muted-foreground capitalize">{state}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Animated progress bar with the current stage, for PROCESSING clones. */
export function CloneProgress({ clone, className }: { clone: VoiceClone; className?: string }) {
  return (
    <div className={cn("grid gap-1.5", className)}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="truncate font-medium text-primary">{clone.stage}…</span>
        <span className="tabular-nums text-muted-foreground">{clone.progress}%</span>
      </div>
      <div className="relative h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`Cloning: ${clone.stage}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={clone.progress}>
        <div className="h-full rounded-full bg-gradient-to-r from-primary to-info transition-[width] duration-1000 ease-linear" style={{ width: `${clone.progress}%` }} />
        <div className="absolute inset-0 animate-pulse bg-gradient-to-r from-transparent via-white/25 to-transparent motion-reduce:hidden" aria-hidden />
      </div>
    </div>
  );
}
