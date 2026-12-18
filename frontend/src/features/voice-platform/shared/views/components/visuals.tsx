import * as React from "react";
import { Badge, cn, type BadgeProps } from "@wavenexa/ui";
import { motion, useReducedMotion } from "framer-motion";
import type { AgentAvatar, AgentStatus, CallStatus, HealthLevel, ProviderStatus, Sentiment, VoiceGender, VoiceProviderKey } from "@/features/voice-platform/shared/models/types";

/** Animated equalizer bars: moving while `active`, resting otherwise. */
export function Waveform({ active, bars = 5, className }: { active: boolean; bars?: number; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <span className={cn("inline-flex h-4 items-end gap-[2px]", className)} aria-hidden>
      {Array.from({ length: bars }, (_, i) => (
        <motion.span
          key={i}
          className="w-[3px] rounded-full bg-current"
          initial={false}
          animate={active && !reduce ? { height: ["30%", "100%", "45%", "80%", "30%"] } : { height: `${30 + ((i * 37) % 50)}%` }}
          transition={active && !reduce ? { duration: 0.9, repeat: Infinity, delay: i * 0.12, ease: "easeInOut" } : { duration: 0.2 }}
        />
      ))}
    </span>
  );
}

const GENDER_TONES: Record<VoiceGender, string> = {
  female: "from-fuchsia-500 to-rose-400",
  male: "from-blue-600 to-sky-400",
  neutral: "from-violet-500 to-indigo-400",
};

/** Round gradient tile with the voice's initial. */
export function VoiceAvatar({ name, gender, size = "md", className }: { name: string; gender: VoiceGender; size?: "sm" | "md" | "lg"; className?: string }) {
  const s = { sm: "size-8 text-xs", md: "size-10 text-sm", lg: "size-14 text-lg" }[size];
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-bold text-white shadow-sm", GENDER_TONES[gender], s, className)} aria-hidden>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** A voice agent's avatar tile (initials or emoji on its color). */
export function AgentAvatarTile({ avatar, name, size = "md", className }: { avatar: AgentAvatar; name: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const s = { sm: "size-8 text-xs rounded-lg", md: "size-10 text-sm rounded-xl", lg: "size-16 text-2xl rounded-2xl" }[size];
  const text = avatar.kind === "emoji" ? avatar.value : (avatar.value || name.split(/\s+/).map((w) => w[0]).join("")).slice(0, 2).toUpperCase();
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center font-bold text-white shadow-sm", s, className)} style={{ background: avatar.color }} aria-hidden>
      {text}
    </span>
  );
}

const PROVIDER_COLORS: Record<VoiceProviderKey, string> = {
  elevenlabs: "#111827",
  azure: "#0078D4",
  google: "#4285F4",
  polly: "#FF9900",
  openai: "#10A37F",
  cartesia: "#7C3AED",
  deepgram: "#13EF93",
  waivenexa: "#2563EB",
};
const PROVIDER_MONO: Record<VoiceProviderKey, string> = { elevenlabs: "11", azure: "Az", google: "G", polly: "P", openai: "AI", cartesia: "C", deepgram: "D", waivenexa: "W" };

/** Provider monogram tile (no vendor logos are bundled). */
export function ProviderMark({ providerKey, size = "md", className }: { providerKey: VoiceProviderKey; size?: "sm" | "md" | "lg"; className?: string }) {
  const s = { sm: "size-7 text-[10px] rounded-md", md: "size-10 text-xs rounded-xl", lg: "size-12 text-sm rounded-xl" }[size];
  const color = PROVIDER_COLORS[providerKey];
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center font-extrabold tracking-tight shadow-sm", s, className)}
      style={{ background: color, color: providerKey === "deepgram" ? "#0b1220" : "#fff" }}
      aria-hidden
    >
      {PROVIDER_MONO[providerKey]}
    </span>
  );
}

type Tone = "success" | "warning" | "destructive" | "info" | "neutral" | "primary";
const toneVariant = (t: Tone): BadgeProps["variant"] => (t === "neutral" ? "secondary" : t === "primary" ? "soft" : t);

function ToneBadge({ tone, children, dot = true, className }: { tone: Tone; children: React.ReactNode; dot?: boolean; className?: string }) {
  return (
    <Badge variant={toneVariant(tone)} size="sm" className={cn("gap-1.5 whitespace-nowrap", className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </Badge>
  );
}

export function HealthBadge({ status, className }: { status: HealthLevel; className?: string }) {
  const map: Record<HealthLevel, [Tone, string]> = { healthy: ["success", "Healthy"], degraded: ["warning", "Degraded"], down: ["destructive", "Down"], unknown: ["neutral", "Unknown"] };
  const [tone, label] = map[status];
  return <ToneBadge tone={tone} className={className}>{label}</ToneBadge>;
}

export function ProviderStatusBadge({ status, className }: { status: ProviderStatus; className?: string }) {
  const map: Record<ProviderStatus, [Tone, string]> = { CONNECTED: ["success", "Connected"], DEMO: ["info", "Demo mode"], ERROR: ["destructive", "Error"], DISABLED: ["neutral", "Disabled"] };
  const [tone, label] = map[status];
  return <ToneBadge tone={tone} className={className}>{label}</ToneBadge>;
}

export function AgentStatusBadge({ status, className }: { status: AgentStatus; className?: string }) {
  const map: Record<AgentStatus, [Tone, string]> = { DRAFT: ["neutral", "Draft"], TESTING: ["info", "Testing"], PUBLISHED: ["success", "Live"], PAUSED: ["warning", "Paused"], ARCHIVED: ["neutral", "Archived"] };
  const [tone, label] = map[status];
  return <ToneBadge tone={tone} className={className}>{label}</ToneBadge>;
}

export function CallStatusBadge({ status, className }: { status: CallStatus; className?: string }) {
  const map: Record<CallStatus, [Tone, string]> = {
    SCHEDULED: ["neutral", "Scheduled"],
    QUEUED: ["info", "Queued"],
    RINGING: ["primary", "Ringing"],
    IN_PROGRESS: ["primary", "In progress"],
    COMPLETED: ["success", "Completed"],
    MISSED: ["warning", "Missed"],
    FAILED: ["destructive", "Failed"],
    VOICEMAIL: ["neutral", "Voicemail"],
    TRANSFERRED: ["info", "Transferred"],
  };
  const [tone, label] = map[status];
  return <ToneBadge tone={tone} className={className}>{label}</ToneBadge>;
}

export function SentimentBadge({ sentiment, className }: { sentiment: Sentiment | null; className?: string }) {
  if (!sentiment) return <span className="text-xs text-muted-foreground">—</span>;
  const map: Record<Sentiment, [Tone, string]> = { positive: ["success", "Positive"], neutral: ["neutral", "Neutral"], negative: ["destructive", "Negative"] };
  const [tone, label] = map[sentiment];
  return <ToneBadge tone={tone} className={className}>{label}</ToneBadge>;
}

/** "Demo" pill shown next to simulated data or audio. */
export function DemoPill({ className, children = "Simulated" }: { className?: string; children?: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center rounded-full border border-dashed border-info/50 bg-info/5 px-2 py-0.5 text-[11px] font-medium text-info", className)}>{children}</span>
  );
}
