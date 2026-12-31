import * as React from "react";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogTitle,
  FormField,
  Input,
  Label,
  Switch,
  cn,
} from "@wavenexa/ui";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRightLeft, Bot, CheckCircle2, Download, FileSpreadsheet, PhoneForwarded, PhoneIncoming, PhoneOutgoing, Upload, Voicemail, XCircle } from "lucide-react";
import { ComboBox } from "@/shared/views/components/pickers";
import { ApiError } from "@/services/api/client";
import { CallStatusBadge, VOICE_LANGUAGES, languageName, useAgentOptions } from "@/features/voice-platform/shared";
import { useCallMutations } from "@/features/voice-platform/call-engine/services/api";
import type { SimulateInboundResult } from "@/features/voice-platform/call-engine/models/types";
import { INTENT_OPTIONS, SimpleSelect, SimulatedTelephonyNote } from "./parts";

const PHONE_RE = /^\+?[\d\s().-]{7,22}$/;
const validPhone = (v: string) => PHONE_RE.test(v.trim()) && v.replace(/\D/g, "").length >= 7 && v.replace(/\D/g, "").length <= 15;
const fieldErrors = (e: ApiError) => (e.details && typeof e.details === "object" ? (e.details as Record<string, string[]>) : {});

/* ------------------------------------------------------------------ simulate inbound */

const LANGS = VOICE_LANGUAGES.filter((l) => ["en-US", "en-IN", "en-GB", "hi-IN", "es-ES", "fr-FR", "de-DE"].includes(l));

export function SimulateInboundDialog({ open, onOpenChange, onOpenCall }: { open: boolean; onOpenChange: (v: boolean) => void; onOpenCall: (id: string) => void }) {
  const { simulate } = useCallMutations();
  const reduce = useReducedMotion();
  const [from, setFrom] = React.useState("");
  const [language, setLanguage] = React.useState("en-US");
  const [intent, setIntent] = React.useState<string | null>(null);
  const [vip, setVip] = React.useState(false);
  const [result, setResult] = React.useState<SimulateInboundResult | null>(null);
  const fromError = from.trim() && !validPhone(from) ? "Enter a valid phone number" : undefined;

  React.useEffect(() => {
    if (!open) setResult(null);
  }, [open]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (fromError) return;
    simulate.mutate({ from: from.trim() || undefined, language, intent: intent ?? undefined, vip }, { onSuccess: (r) => setResult(r) });
  };

  const routedIcon = result ? { agent: Bot, human: PhoneForwarded, voicemail: Voicemail, rejected: XCircle }[result.routedTo.kind] : Bot;
  const RoutedIcon = routedIcon;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogIcon>
            <PhoneIncoming />
          </DialogIcon>
          <DialogTitle>Simulate an inbound call</DialogTitle>
          <DialogDescription>Runs the call through business hours, routing rules and fallbacks exactly like a real call, and shows each decision.</DialogDescription>
        </DialogHeader>
        {!result ? (
          <form id="simulate-inbound" onSubmit={submit} className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Caller number" description="Leave empty for a random number." error={fromError}>
                <Input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="+91 98765 43210" inputMode="tel" autoComplete="off" />
              </FormField>
              <FormField label="Caller language">
                <SimpleSelect value={language} onChange={(v) => setLanguage(v ?? "en-US")} options={LANGS.map((l) => ({ value: l, label: `${languageName(l)} (${l})` }))} />
              </FormField>
              <FormField label="Detected intent" description="What the caller says they need.">
                <SimpleSelect value={intent} onChange={setIntent} options={INTENT_OPTIONS} noneLabel="Not detected yet" />
              </FormField>
              <div className="grid gap-2">
                <Label htmlFor="sim-vip">VIP caller</Label>
                <div className="flex h-10 items-center gap-3 rounded-lg border border-border px-3">
                  <Switch id="sim-vip" checked={vip} onCheckedChange={setVip} />
                  <span className="text-sm text-muted-foreground">{vip ? "Matches the “vip” rule" : "Regular caller"}</span>
                </div>
              </div>
            </div>
            <SimulatedTelephonyNote />
          </form>
        ) : (
          <div className="grid gap-4" aria-live="polite">
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-muted/40 p-3">
              <span className={cn("grid size-10 place-items-center rounded-xl", result.routedTo.kind === "agent" ? "bg-success/12 text-success" : result.routedTo.kind === "rejected" ? "bg-destructive/12 text-destructive" : "bg-info/12 text-info")}>
                <RoutedIcon className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm text-muted-foreground">Routed to</p>
                <p className="truncate font-bold">{result.routedTo.label}</p>
              </div>
              <CallStatusBadge status={result.call.status} />
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold">Routing decision</h3>
              <ol className="relative grid gap-2 border-l border-border pl-5">
                {result.decision.map((step, i) => (
                  <motion.li
                    key={i}
                    initial={reduce ? false : { opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.08, duration: 0.2 }}
                    className="relative text-sm"
                  >
                    <span className="absolute -left-[27px] top-0.5 grid size-4 place-items-center rounded-full bg-primary text-[9px] font-bold text-primary-foreground" aria-hidden>
                      {i + 1}
                    </span>
                    {step}
                  </motion.li>
                ))}
              </ol>
            </div>
            <SimulatedTelephonyNote />
          </div>
        )}
        <DialogFooter>
          {!result ? (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" form="simulate-inbound" loading={simulate.isPending} leftIcon={<PhoneIncoming />}>
                Simulate call
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => setResult(null)}>
                Simulate another
              </Button>
              <Button
                leftIcon={<CheckCircle2 />}
                onClick={() => {
                  onOpenChange(false);
                  onOpenCall(result.call.id);
                }}
              >
                View call
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ outbound */

const toLocalInput = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export function OutboundCallDialog({ open, onOpenChange, defaultAgentId }: { open: boolean; onOpenChange: (v: boolean) => void; defaultAgentId?: string | null }) {
  const { outbound } = useCallMutations();
  const agents = useAgentOptions();
  const published = React.useMemo(() => (agents.data ?? []).filter((a) => a.status === "PUBLISHED"), [agents.data]);
  const [agentId, setAgentId] = React.useState<string | null>(null);
  const [to, setTo] = React.useState("");
  const [name, setName] = React.useState("");
  const [later, setLater] = React.useState(false);
  const [when, setWhen] = React.useState(() => toLocalInput(new Date(Date.now() + 60 * 60_000)));
  const [touched, setTouched] = React.useState(false);
  const [server, setServer] = React.useState<Record<string, string[]>>({});

  React.useEffect(() => {
    if (open) {
      setAgentId(defaultAgentId && published.some((a) => a.id === defaultAgentId) ? defaultAgentId : (published[0]?.id ?? null));
      setTo("");
      setName("");
      setLater(false);
      setTouched(false);
      setServer({});
      setWhen(toLocalInput(new Date(Date.now() + 60 * 60_000)));
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const errors = {
    agentId: !agentId ? "Choose a live agent" : server.agentId?.[0],
    to: !validPhone(to) ? "Enter a valid phone number, e.g. +91 98765 43210" : server.to?.[0],
    customerName: name.trim().length < 2 ? "Enter the customer's name" : server.customerName?.[0],
    scheduledAt: later && (!when || Date.parse(when) <= Date.now()) ? "Pick a time in the future" : server.scheduledAt?.[0],
  };
  const show = (k: keyof typeof errors) => (touched ? errors[k] : undefined);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (Object.values(errors).some(Boolean)) return;
    outbound.mutate(
      { agentId: agentId!, to: to.trim(), customerName: name.trim(), scheduledAt: later ? new Date(when).toISOString() : null },
      {
        onSuccess: () => onOpenChange(false),
      },
    );
  };

  React.useEffect(() => {
    if (outbound.error instanceof ApiError) setServer(fieldErrors(outbound.error));
  }, [outbound.error]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogIcon>
            <PhoneOutgoing />
          </DialogIcon>
          <DialogTitle>Place an outbound call</DialogTitle>
          <DialogDescription>A live voice agent calls the customer now or at a scheduled time.</DialogDescription>
        </DialogHeader>
        <form id="outbound-call" onSubmit={submit} className="grid gap-4" noValidate>
          <FormField label="Voice agent" required error={show("agentId")} description={published.length ? `${published.length} live agent${published.length === 1 ? "" : "s"}` : undefined}>
            <ComboBox
              value={agentId}
              onChange={setAgentId}
              loading={agents.isLoading}
              options={published.map((a) => ({ value: a.id, label: a.name, description: a.role || a.template }))}
              placeholder="Choose a live agent"
              searchPlaceholder="Search agents…"
              emptyText="No live agents: publish an agent first"
            />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Phone number" required error={show("to")}>
              <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="+91 98765 43210" inputMode="tel" autoComplete="tel" />
            </FormField>
            <FormField label="Customer name" required error={show("customerName")}>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Anjali Mehta" maxLength={80} autoComplete="name" />
            </FormField>
          </div>
          <div className="grid gap-3 rounded-xl border border-border p-3">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="outbound-later">Schedule for later</Label>
              <Switch id="outbound-later" checked={later} onCheckedChange={setLater} />
            </div>
            {later && (
              <FormField label="Call at" error={show("scheduledAt")}>
                <Input type="datetime-local" value={when} min={toLocalInput(new Date())} onChange={(e) => setWhen(e.target.value)} />
              </FormField>
            )}
          </div>
          <SimulatedTelephonyNote />
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="outbound-call" loading={outbound.isPending} leftIcon={<PhoneOutgoing />}>
            {later ? "Schedule call" : "Call now"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ transfer */

const TRANSFER_TARGETS = ["Tier 2 Support", "Duty manager (Operations)", "Enterprise Sales team", "Finance team", "+91 80 4719 2200"];

export function TransferDialog({ callId, customer, onOpenChange }: { callId: string | null; customer?: string; onOpenChange: (v: boolean) => void }) {
  const { transfer } = useCallMutations();
  const [target, setTarget] = React.useState("");
  React.useEffect(() => {
    if (callId) setTarget("");
  }, [callId]);
  const invalid = target.trim().length < 2;
  return (
    <Dialog open={!!callId} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogIcon>
            <ArrowRightLeft />
          </DialogIcon>
          <DialogTitle>Transfer call</DialogTitle>
          <DialogDescription>{customer ? `Hand ${customer} over to a person or team.` : "Hand the caller over to a person or team."}</DialogDescription>
        </DialogHeader>
        <form
          id="transfer-call"
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!invalid && callId) transfer.mutate({ id: callId, target: target.trim() }, { onSuccess: () => onOpenChange(false) });
          }}
        >
          <FormField label="Transfer to" required>
            <Input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Team, person or phone number" maxLength={120} autoFocus />
          </FormField>
          <div className="flex flex-wrap gap-1.5" aria-label="Suggestions">
            {TRANSFER_TARGETS.map((t) => (
              <button key={t} type="button" onClick={() => setTarget(t)} className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <Badge variant={target === t ? "soft" : "outline"} size="md" className="cursor-pointer">
                  {t}
                </Badge>
              </button>
            ))}
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="transfer-call" disabled={invalid} loading={transfer.isPending} leftIcon={<ArrowRightLeft />}>
            Transfer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ bulk excel / csv */

const DEFAULT_CAMPAIGN_PROMPT = "Ask the client whether they have any business updates and whether they need any help from our organization.";

function downloadSampleCsv() {
  const csv = "name,phone,business,notes\nRavi Kumar,+917815863866,Retail Store,Monthly check-in\nAnita Sharma,+919876543210,Logistics,Follow up on support";
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "clients-call-list.csv";
  a.click();
  URL.revokeObjectURL(url);
}

export function BulkOutboundDialog({ open, onOpenChange, defaultAgentId }: { open: boolean; onOpenChange: (v: boolean) => void; defaultAgentId?: string | null }) {
  const { bulkOutbound } = useCallMutations();
  const agents = useAgentOptions();
  const published = React.useMemo(() => (agents.data ?? []).filter((a) => a.status === "PUBLISHED"), [agents.data]);
  const [agentId, setAgentId] = React.useState<string | null>(null);
  const [promptFocus, setPromptFocus] = React.useState(DEFAULT_CAMPAIGN_PROMPT);
  const [file, setFile] = React.useState<{ name: string; base64: string } | null>(null);
  const [fileError, setFileError] = React.useState<string>();
  const [summary, setSummary] = React.useState<{ total: number; queued: number; failed: Array<{ row: number; name: string; phone: string; reason: string }> } | null>(null);

  React.useEffect(() => {
    if (open) {
      setAgentId(defaultAgentId && published.some((a) => a.id === defaultAgentId) ? defaultAgentId : (published[0]?.id ?? null));
      setPromptFocus(DEFAULT_CAMPAIGN_PROMPT);
      setFile(null);
      setFileError(undefined);
      setSummary(null);
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleFile = (selected: File | undefined) => {
    setFileError(undefined);
    if (!selected) {
      setFile(null);
      return;
    }
    if (!/\.(xlsx|csv)$/i.test(selected.name)) {
      setFileError("Upload an .xlsx (Excel) or .csv file.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === "string" ? reader.result : "";
      const base64 = res.includes(",") ? res.split(",")[1]! : res;
      setFile({ name: selected.name, base64 });
    };
    reader.readAsDataURL(selected);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!agentId || !file) {
      if (!file) setFileError("Choose an Excel (.xlsx) or CSV file first.");
      return;
    }
    bulkOutbound.mutate(
      { agentId, promptFocus: promptFocus.trim() || undefined, fileName: file.name, fileBase64: file.base64 },
      { onSuccess: (res) => setSummary({ total: res.total, queued: res.queued, failed: res.failed }) },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogIcon>
            <FileSpreadsheet />
          </DialogIcon>
          <DialogTitle>Bulk AI calls from Excel / CSV</DialogTitle>
          <DialogDescription>Upload a client list (.xlsx or .csv with name, phone, business columns). The selected AI agent calls each client and logs updates in Call History &amp; Conversation Intelligence.</DialogDescription>
        </DialogHeader>
        {!summary ? (
          <form id="bulk-outbound-call" onSubmit={submit} className="grid gap-4" noValidate>
            <FormField label="Voice agent" required description={published.length ? `${published.length} live agent${published.length === 1 ? "" : "s"}` : "Publish an agent first"}>
              <ComboBox
                value={agentId}
                onChange={setAgentId}
                options={published.map((a) => ({ value: a.id, label: a.name, hint: a.role }))}
                placeholder={agents.isLoading ? "Loading agents…" : published.length ? "Choose an agent" : "No live agents"}
              />
            </FormField>
            <FormField label="Client spreadsheet (.xlsx or .csv)" required error={fileError}>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium hover:bg-muted">
                  <Upload className="size-4" />
                  <span>{file ? file.name : "Choose Excel / CSV file"}</span>
                  <input type="file" accept=".xlsx,.csv" className="sr-only" onChange={(e) => handleFile(e.target.files?.[0])} />
                </label>
                <Button type="button" variant="ghost" size="sm" leftIcon={<Download />} onClick={downloadSampleCsv}>
                  Sample CSV
                </Button>
              </div>
            </FormField>
            <FormField label="AI call goal" description="What the agent should ask each client on the call.">
              <Input value={promptFocus} onChange={(e) => setPromptFocus(e.target.value)} maxLength={500} />
            </FormField>
          </form>
        ) : (
          <div className="grid gap-3 rounded-xl border border-border bg-muted/40 p-4 text-sm">
            <div className="flex items-center gap-2 font-semibold text-success">
              <CheckCircle2 className="size-4" />
              <span>Started {summary.queued} of {summary.total} calls</span>
            </div>
            {summary.failed.length > 0 && (
              <div className="text-xs text-muted-foreground">
                Skipped {summary.failed.length} row(s): {summary.failed.map((f) => `${f.name} (${f.reason})`).join(", ")}
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          {!summary ? (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" form="bulk-outbound-call" disabled={!agentId || !file} loading={bulkOutbound.isPending} leftIcon={<PhoneOutgoing />}>
                Start bulk calls
              </Button>
            </>
          ) : (
            <Button onClick={() => onOpenChange(false)}>Done</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
