import { transient } from "@/services/api/recovery";
import { StaleNotice } from "@/shared/views/components/recovery";
import * as React from "react";
import { usePathname, useRouter, useSearchParams, dynamic } from "@/shared/controllers/router";
import { Button, Tabs, TabsContent, TabsList, TabsTrigger } from "@wavenexa/ui";
import { FileSpreadsheet, PhoneIncoming, PhoneOutgoing } from "lucide-react";
import { MountOnOpen, PanelSkeleton } from "@/shared/views/components/lazy";
import { ErrorState, PageSkeleton, useActionParam, useCan } from "@/shared";
import { VoicePage, type CallEngineConfig } from "@/features/voice-platform/shared";
import { useCallEngineConfig, useCallMutations } from "@/features/voice-platform/call-engine/services/api";
import { ReadOnlyNote, UnsavedBar } from "@/features/voice-platform/call-engine/views/components/config-bar";
import type { ConfigPatch } from "@/features/voice-platform/call-engine/views/components/config-editor";
import { LiveBoard } from "@/features/voice-platform/call-engine/views/components/live-board";
import { SimulatedTelephonyNote } from "@/features/voice-platform/call-engine/views/components/parts";

// Only one tab panel renders at a time: "Live" (the default) is eager, the others are code-split.
const tabLoading = () => <PanelSkeleton rows={6} label="Loading tab" />;
const CallHistory = dynamic(() => import("@/features/voice-platform/call-engine/views/components/call-history").then((m) => m.CallHistory), { loading: tabLoading });
const RoutingEditor = dynamic(() => import("@/features/voice-platform/call-engine/views/components/config-editor").then((m) => m.RoutingEditor), { loading: tabLoading });
const HoursEditor = dynamic(() => import("@/features/voice-platform/call-engine/views/components/config-editor").then((m) => m.HoursEditor), { loading: tabLoading });
const SettingsEditor = dynamic(() => import("@/features/voice-platform/call-engine/views/components/config-editor").then((m) => m.SettingsEditor), { loading: tabLoading });

// Overlays are downloaded the first time they open.
const CallDetailSheet = dynamic(() => import("@/features/voice-platform/call-engine/views/components/call-detail-sheet").then((m) => m.CallDetailSheet), { loading: () => null });
const TransferDialog = dynamic(() => import("@/features/voice-platform/call-engine/views/components/dialogs").then((m) => m.TransferDialog), { loading: () => null });
const SimulateInboundDialog = dynamic(() => import("@/features/voice-platform/call-engine/views/components/dialogs").then((m) => m.SimulateInboundDialog), { loading: () => null });
const OutboundCallDialog = dynamic(() => import("@/features/voice-platform/call-engine/views/components/dialogs").then((m) => m.OutboundCallDialog), { loading: () => null });
const BulkOutboundDialog = dynamic(() => import("@/features/voice-platform/call-engine/views/components/dialogs").then((m) => m.BulkOutboundDialog), { loading: () => null });

const TABS = [
  { value: "live", label: "Live" },
  { value: "history", label: "Call history" },
  { value: "routing", label: "Routing" },
  { value: "hours", label: "Business hours" },
  { value: "settings", label: "Voicemail & queue" },
] as const;
type Tab = (typeof TABS)[number]["value"];

/** Call-engine settings draft with dirty tracking (shared by the three settings tabs). */
function useConfigDraft(enabled: boolean) {
  const { data, isLoading, error, refetch } = useCallEngineConfig(enabled);
  const { saveConfig } = useCallMutations();
  const [draft, setDraft] = React.useState<CallEngineConfig | null>(null);
  const dirty = !!draft && !!data && JSON.stringify(draft) !== JSON.stringify(data);
  React.useEffect(() => {
    if (data && !dirty) setDraft(structuredClone(data));
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const patch: ConfigPatch = React.useCallback((fn) => setDraft((d) => (d ? fn(d) : d)), []);
  return {
    draft,
    dirty,
    isLoading,
    error,
    refetch,
    patch,
    saving: saveConfig.isPending,
    save: () => draft && saveConfig.mutate(draft, { onSuccess: (saved) => setDraft(structuredClone(saved)) }),
    discard: () => data && setDraft(structuredClone(data)),
  };
}

/** Call Engine: live board, call history, routing, business hours and call handling settings. */
export function CallEnginePage() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = (TABS.some((t) => t.value === params.get("tab")) ? params.get("tab") : "live") as Tab;
  const callParam = params.get("call");
  const canCall = useCan("voice:create");
  const canManage = useCan("voice:manage");
  const [simulateOpen, setSimulateOpen] = React.useState(false);
  const [outboundOpen, setOutboundOpen] = React.useState(false);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [transfer, setTransfer] = React.useState<{ id: string; customer: string } | null>(null);
  const config = useConfigDraft(["routing", "hours", "settings"].includes(tab));

  const setParams = React.useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(changes)) {
        if (v === null) next.delete(k);
        else next.set(k, v);
      }
      router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );
  const openCall = React.useCallback((id: string | null) => setParams({ call: id }), [setParams]);
  const onTransfer = React.useCallback((id: string, customer: string) => setTransfer({ id, customer }), []);

  useActionParam("simulate", () => setSimulateOpen(true));
  useActionParam("outbound", () => setOutboundOpen(true));

  const settingsTab = tab === "routing" || tab === "hours" || tab === "settings";

  return (
    <VoicePage
      title="Call Engine"
      icon="PhoneCall"
      description="Live calls, call history, routing rules, business hours and call handling."
      actions={
        canCall ? (
          <>
            <Button variant="outline" size="sm" leftIcon={<PhoneIncoming />} onClick={() => setSimulateOpen(true)}>
              Simulate inbound
            </Button>
            <Button variant="outline" size="sm" leftIcon={<FileSpreadsheet />} onClick={() => setBulkOpen(true)}>
              Bulk Excel / CSV
            </Button>
            <Button size="sm" leftIcon={<PhoneOutgoing />} onClick={() => setOutboundOpen(true)}>
              Place outbound call
            </Button>
          </>
        ) : undefined
      }
    >
      <SimulatedTelephonyNote className="-mt-3" />
      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v === "live" ? null : v })} className="min-w-0">
        <div className="-mx-1 overflow-x-auto px-1 pb-1 scrollbar-thin">
          <TabsList className="w-max">
            {TABS.map((t) => (
              <TabsTrigger key={t.value} value={t.value}>
                {t.label}
                {config.dirty && (t.value === "routing" || t.value === "hours" || t.value === "settings") && <span className="ml-1 size-1.5 rounded-full bg-warning" aria-label="unsaved changes" />}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value="live" className="min-w-0">
          <LiveBoard onOpen={openCall} onTransfer={onTransfer} />
        </TabsContent>
        <TabsContent value="history" className="min-w-0">
          <CallHistory onOpen={openCall} onTransfer={onTransfer} />
        </TabsContent>
        {settingsTab &&
          (config.isLoading || !config.draft || (config.error && !transient(config.error)) ? (
            config.error ? (
              <ErrorState error={config.error} onRetry={() => config.refetch()} />
            ) : (
              <PageSkeleton cards={2} />
            )
          ) : (
            <div className="grid min-w-0 gap-4">
              {config.error && <StaleNotice retry={() => config.refetch({ cancelRefetch: false })} />}
              {!canManage && <ReadOnlyNote />}
              <TabsContent value="routing" className="min-w-0">
                <RoutingEditor draft={config.draft} patch={config.patch} readOnly={!canManage} />
              </TabsContent>
              <TabsContent value="hours" className="min-w-0">
                <HoursEditor draft={config.draft} patch={config.patch} readOnly={!canManage} />
              </TabsContent>
              <TabsContent value="settings" className="min-w-0">
                <SettingsEditor draft={config.draft} patch={config.patch} readOnly={!canManage} />
              </TabsContent>
            </div>
          ))}
      </Tabs>
      {canManage && <UnsavedBar show={config.dirty} saving={config.saving} onSave={config.save} onDiscard={config.discard} />}

      <MountOnOpen open={!!callParam}>
        <CallDetailSheet callId={callParam} onOpenChange={(o) => !o && openCall(null)} onTransfer={onTransfer} />
      </MountOnOpen>
      <MountOnOpen open={!!transfer}>
        <TransferDialog callId={transfer?.id ?? null} customer={transfer?.customer} onOpenChange={(o) => !o && setTransfer(null)} />
      </MountOnOpen>
      <MountOnOpen open={simulateOpen}>
        <SimulateInboundDialog
          open={simulateOpen}
          onOpenChange={setSimulateOpen}
          onOpenCall={(id) => {
            setParams({ tab: null, call: id });
          }}
        />
      </MountOnOpen>
      <MountOnOpen open={outboundOpen}>
        <OutboundCallDialog open={outboundOpen} onOpenChange={setOutboundOpen} />
      </MountOnOpen>
      <MountOnOpen open={bulkOpen}>
        <BulkOutboundDialog open={bulkOpen} onOpenChange={setBulkOpen} />
      </MountOnOpen>
    </VoicePage>
  );
}
