import * as React from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from "@wavenexa/ui-components";
import { Info, PhoneIncoming, PhoneOutgoing } from "lucide-react";
import { DemoPill, type CallDirection } from "@/modules/voice-platform/shared";

export function DirectionIcon({ direction, className }: { direction: CallDirection; className?: string }) {
  const Icon = direction === "inbound" ? PhoneIncoming : PhoneOutgoing;
  return (
    <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", direction === "inbound" ? "bg-primary/10 text-primary" : "bg-info/12 text-info-700 dark:text-info", className)}>
      <Icon className="size-4" aria-hidden />
      <span className="sr-only">{direction === "inbound" ? "Inbound" : "Outbound"}</span>
    </span>
  );
}

export function CustomerCell({ name, phone, direction }: { name: string; phone: string | null; direction?: CallDirection }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {direction && <DirectionIcon direction={direction} />}
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold">{name}</div>
        {phone && <div className="truncate text-xs tabular-nums text-muted-foreground">{phone}</div>}
      </div>
    </div>
  );
}

/** Note shown wherever calls are placed: telephony is simulated. */
export function SimulatedTelephonyNote({ className }: { className?: string }) {
  return (
    <p className={cn("flex flex-wrap items-center gap-2 text-xs text-muted-foreground", className)}>
      <Info className="size-3.5 shrink-0 text-info" aria-hidden />
      <span>No telephony carrier connected: calls are simulated.</span>
      <DemoPill>Simulated</DemoPill>
    </p>
  );
}

export interface Option {
  value: string;
  label: string;
}

/** Select with an options list; `""` is mapped to a "none" item when `noneLabel` is given. */
export function SimpleSelect({
  value,
  onChange,
  options,
  noneLabel,
  placeholder,
  id,
  size = "md",
  disabled,
  className,
  "aria-label": ariaLabel,
}: {
  value: string | null | undefined;
  onChange: (v: string | null) => void;
  options: Option[];
  noneLabel?: string;
  placeholder?: string;
  id?: string;
  size?: "sm" | "md";
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <Select value={value ?? (noneLabel ? "__none" : undefined)} onValueChange={(v) => onChange(v === "__none" ? null : v)} disabled={disabled}>
      <SelectTrigger id={id} size={size} className={className} aria-label={ariaLabel}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {noneLabel && <SelectItem value="__none">{noneLabel}</SelectItem>}
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export const CALL_STATUS_OPTIONS: Option[] = [
  { value: "COMPLETED", label: "Completed" },
  { value: "TRANSFERRED", label: "Transferred" },
  { value: "IN_PROGRESS", label: "In progress" },
  { value: "QUEUED", label: "Queued" },
  { value: "RINGING", label: "Ringing" },
  { value: "SCHEDULED", label: "Scheduled" },
  { value: "MISSED", label: "Missed" },
  { value: "VOICEMAIL", label: "Voicemail" },
  { value: "FAILED", label: "Failed" },
];

export const SENTIMENT_OPTIONS: Option[] = [
  { value: "positive", label: "Positive" },
  { value: "neutral", label: "Neutral" },
  { value: "negative", label: "Negative" },
];

/** Intents the scripted conversations understand (used by the inbound simulator and routing rules). */
export const INTENT_OPTIONS: Option[] = [
  { value: "billing", label: "Billing question" },
  { value: "book_demo", label: "Book a demo" },
  { value: "order_status", label: "Order status" },
  { value: "account_access", label: "Account access" },
  { value: "book_appointment", label: "Book an appointment" },
  { value: "technical_issue", label: "Technical issue" },
  { value: "complaint", label: "Complaint" },
  { value: "speak_to_sales", label: "Speak to sales" },
];

export const intentLabel = (v: string | null | undefined) => (v ? (INTENT_OPTIONS.find((o) => o.value === v)?.label ?? v.replace(/_/g, " ")) : "—");

/** 75 → "1:15", live timers. */
export function elapsed(fromIso: string | null | undefined, now: number) {
  if (!fromIso) return "—";
  const s = Math.max(0, Math.floor((now - Date.parse(fromIso)) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` : `${m}:${String(s % 60).padStart(2, "0")}`;
}

/** "in 1h 35m" / "in 4m" for scheduled calls. */
export function untilLabel(iso: string | null | undefined, now: number) {
  if (!iso) return "—";
  const s = Math.round((Date.parse(iso) - now) / 1000);
  if (s <= 0) return "dialing now";
  const h = Math.floor(s / 3600);
  const m = Math.ceil((s % 3600) / 60);
  return h ? `in ${h}h ${m}m` : `in ${m}m`;
}

export const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
