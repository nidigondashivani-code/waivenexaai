import * as React from "react";
import { Alert, Badge, Button, Card, Checkbox, Input, Textarea } from "@wavenexa/ui";
import { Activity, Bot, Download, History, MessageSquare, Play, RefreshCw, Sparkles, Trash2, Upload, Volume2, X } from "lucide-react";
import { SectionCard } from "@/shared/views/components/display";
import { formatDateTime } from "@/shared";
import { formatDuration } from "@/features/voice-platform/shared/services/utils/format";
import type { VoiceChangerPreset, VoiceChangerSettings } from "@/features/voice-platform/shared/models/types";
import {
  useChangerActivity,
  useChangerStudioMutations,
  usePresets,
  useVoiceAgentsForPreset,
  type AudioAnalysisResult,
  type PreviewGenerationResult,
} from "@/features/voice-platform/voice-changer/services/api";

interface VersionSnapshot {
  id: string;
  label: string;
  createdAt: string;
  settings: VoiceChangerSettings;
}

const VERSIONS_KEY = "gavox_vc_versions_v1";

function loadVersions(): VersionSnapshot[] {
  try {
    const raw = localStorage.getItem(VERSIONS_KEY);
    return raw ? (JSON.parse(raw) as VersionSnapshot[]) : [];
  } catch {
    return [];
  }
}

function MetricBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="grid gap-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-foreground">{label}</span>
        <span className="font-semibold tabular-nums text-primary">{value}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
    </div>
  );
}

export function TestConversationCard({
  settings,
  creditsRemaining,
}: {
  settings: VoiceChangerSettings;
  creditsRemaining?: number;
}) {
  const studio = useChangerStudioMutations();
  const [testText, setTestText] = React.useState("Hello. Welcome to GAVOX AI. How can I help you today?");
  const [testAudioUrl, setTestAudioUrl] = React.useState<string | null>(null);
  const [lastSpokenText, setLastSpokenText] = React.useState<string | null>(null);

  const replayBrowserSpeech = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = Math.max(0.5, Math.min(2, settings.speed));
    utter.pitch = Math.max(0.2, Math.min(2, 1 + settings.pitch / 12));
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
  };

  const handleTestConversation = async () => {
    if (testAudioUrl) {
      URL.revokeObjectURL(testAudioUrl);
      setTestAudioUrl(null);
    }
    const res = await studio.testConversation.mutateAsync({ text: testText, settings });
    setLastSpokenText(res.text);
    if (res.audioBase64) {
      const bytes = Uint8Array.from(atob(res.audioBase64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: res.mimeType || "audio/mpeg" }));
      setTestAudioUrl(url);
      new Audio(url).play().catch(() => undefined);
    } else {
      replayBrowserSpeech(res.text);
    }
  };

  return (
    <SectionCard
      title="Test conversation"
      description="Generate and play speech with your customized voice (10 credits)."
      action={<MessageSquare className="size-4 text-primary" aria-hidden />}
    >
      <div className="grid gap-3">
        <Textarea
          rows={3}
          value={testText}
          onChange={(e) => setTestText(e.target.value)}
          placeholder="Hello. Welcome to GAVOX AI. How can I help you today?"
        />
        <Button
          type="button"
          leftIcon={<Volume2 />}
          loading={studio.testConversation.isPending}
          disabled={!testText.trim() || (creditsRemaining !== undefined && creditsRemaining < 10)}
          onClick={handleTestConversation}
        >
          Generate &amp; play speech (10 credits)
        </Button>
        {(testAudioUrl || lastSpokenText) && (
          <div className="grid gap-2 rounded-lg border border-border bg-muted/30 p-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-foreground">Generated recording</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                leftIcon={<Play className="size-3.5" />}
                onClick={() => {
                  if (testAudioUrl) new Audio(testAudioUrl).play().catch(() => undefined);
                  else if (lastSpokenText) replayBrowserSpeech(lastSpokenText);
                }}
              >
                Replay
              </Button>
            </div>
            {testAudioUrl && <audio controls src={testAudioUrl} className="h-9 w-full" />}
            {lastSpokenText && <p className="text-xs text-muted-foreground">&ldquo;{lastSpokenText}&rdquo;</p>}
          </div>
        )}
      </div>
    </SectionCard>
  );
}

export function VoiceStudioWorkspace({
  settings,
  onApplySettings,
  selectedPreset,
  analysis,
  analyzing,
  audioId,
  duration,
  noiseFloor,
  onPreviewGenerated,
  creditsRemaining,
  creditsUsed,
}: {
  settings: VoiceChangerSettings;
  onApplySettings: (s: VoiceChangerSettings) => void;
  selectedPreset: VoiceChangerPreset | null;
  analysis: AudioAnalysisResult | null;
  analyzing: boolean;
  audioId: string | null;
  duration: number;
  noiseFloor?: number;
  onPreviewGenerated?: () => void;
  creditsRemaining?: number;
  creditsUsed?: number;
}) {
  const studio = useChangerStudioMutations();
  const presets = usePresets();
  const agents = useVoiceAgentsForPreset();
  const activity = useChangerActivity();

  const [previewResult, setPreviewResult] = React.useState<PreviewGenerationResult | null>(null);
  const [previewError, setPreviewError] = React.useState<string | null>(null);
  const [previewCancelled, setPreviewCancelled] = React.useState(false);

  const [selectedAgentIds, setSelectedAgentIds] = React.useState<string[]>([]);
  const [assignPresetId, setAssignPresetId] = React.useState<string>("");

  const [versions, setVersions] = React.useState<VersionSnapshot[]>(() => loadVersions());
  const [compareId, setCompareId] = React.useState<string | null>(null);
  const importInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!assignPresetId && (selectedPreset?.id || presets.data?.[0]?.id)) {
      setAssignPresetId(selectedPreset?.id ?? presets.data?.[0]?.id ?? "");
    }
  }, [assignPresetId, selectedPreset, presets.data]);

  const persistVersions = (next: VersionSnapshot[]) => {
    setVersions(next);
    try {
      localStorage.setItem(VERSIONS_KEY, JSON.stringify(next.slice(0, 20)));
    } catch {
      /* storage quota ignored */
    }
  };

  const handleGeneratePreview = async () => {
    setPreviewError(null);
    setPreviewCancelled(false);
    try {
      const res = await studio.generatePreview.mutateAsync({
        ...(audioId ? { audioId } : {}),
        settings,
        ...(duration > 0 ? { duration } : {}),
        ...(noiseFloor !== undefined ? { noiseFloor } : {}),
      });
      if (!previewCancelled) {
        setPreviewResult(res);
        onPreviewGenerated?.();
      }
    } catch (err) {
      setPreviewError((err as Error).message || "Preview generation failed.");
    }
  };

  const handleExportJson = () => {
    const payload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      preset: {
        name: selectedPreset?.name ?? "Custom Voice Preset",
        description: selectedPreset?.description ?? "Exported from GAVOX AI Voice Customization",
        settings,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(selectedPreset?.name ?? "voice-preset").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImportJson = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    const json = JSON.parse(text) as Record<string, unknown>;
    await studio.importPreset.mutateAsync(json);
  };

  const saveVersionSnapshot = () => {
    const snap: VersionSnapshot = {
      id: `${Date.now()}`,
      label: `v${versions.length + 1} · ${settings.tone} (${settings.pitch > 0 ? "+" : ""}${settings.pitch} st)`,
      createdAt: new Date().toISOString(),
      settings: { ...settings },
    };
    persistVersions([snap, ...versions]);
  };

  const compared = versions.find((v) => v.id === compareId) ?? null;

  return (
    <div className="grid gap-6">
      {/* Phase 2: Audio Analysis */}
      <SectionCard
        title="Audio analysis"
        description="Automatic inspection of duration, sample rate, bit rate, noise floor, and speech speed."
        action={analyzing ? <Badge variant="soft">Analyzing…</Badge> : analysis ? <Badge variant="success">Quality {analysis.qualityScore}/100</Badge> : null}
      >
        {analysis ? (
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-border p-2.5">
                <p className="text-[11px] text-muted-foreground">Duration</p>
                <p className="text-sm font-semibold tabular-nums">{formatDuration(analysis.duration)}</p>
              </div>
              <div className="rounded-lg border border-border p-2.5">
                <p className="text-[11px] text-muted-foreground">Sample Rate</p>
                <p className="text-sm font-semibold tabular-nums">{(analysis.sampleRate / 1000).toFixed(1)} kHz</p>
              </div>
              <div className="rounded-lg border border-border p-2.5">
                <p className="text-[11px] text-muted-foreground">Bit Rate</p>
                <p className="text-sm font-semibold tabular-nums">{Math.round(analysis.bitRate / 1000)} kbps</p>
              </div>
              <div className="rounded-lg border border-border p-2.5">
                <p className="text-[11px] text-muted-foreground">Noise / SNR</p>
                <p className="text-sm font-semibold tabular-nums">{analysis.noiseEstimation.label} ({analysis.noiseEstimation.snrDb} dB)</p>
              </div>
              <div className="rounded-lg border border-border p-2.5">
                <p className="text-[11px] text-muted-foreground">Language</p>
                <p className="text-sm font-semibold">{analysis.language}</p>
              </div>
              <div className="rounded-lg border border-border p-2.5">
                <p className="text-[11px] text-muted-foreground">Speech Speed</p>
                <p className="text-sm font-semibold">{analysis.speechSpeed}</p>
              </div>
              <div className="rounded-lg border border-border p-2.5">
                <p className="text-[11px] text-muted-foreground">Channels</p>
                <p className="text-sm font-semibold">{analysis.channels === 1 ? "Mono" : `${analysis.channels} ch`}</p>
              </div>
              <div className="rounded-lg border border-border p-2.5">
                <p className="text-[11px] text-muted-foreground">Audio Quality</p>
                <p className="text-sm font-semibold">{analysis.qualityScore}%</p>
              </div>
            </div>
            {analysis.recommendations.length > 0 && (
              <Alert variant="info" title="Recommendations">
                <ul className="list-disc pl-4 text-xs">
                  {analysis.recommendations.map((r, i) => <li key={i}>{r}</li>)}
                </ul>
              </Alert>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Record a clip or upload an audio file to run automatic audio analysis.</p>
        )}
      </SectionCard>

      {/* Phases 5 & 9 & 12: Live Preview Generation, Voice Quality Metrics & Credit Balance */}
      <SectionCard
        title="Live preview & voice quality metrics"
        description="Generate a customized preview (5 credits) and inspect Voice Match, Naturalness, Clarity, Emotion, and Noise Score."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {creditsRemaining !== undefined && (
              <Badge variant={creditsRemaining < 5 ? "destructive" : "soft"}>
                Credits: {creditsRemaining.toLocaleString("en-IN")} {creditsUsed !== undefined ? `(${creditsUsed} used)` : ""}
              </Badge>
            )}
            {studio.generatePreview.isPending ? (
              <Button type="button" size="sm" variant="outline" leftIcon={<X />} onClick={() => setPreviewCancelled(true)}>
                Cancel
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                leftIcon={<Sparkles />}
                onClick={handleGeneratePreview}
                disabled={creditsRemaining !== undefined && creditsRemaining < 5}
              >
                Generate preview (5 credits)
              </Button>
            )}
          </div>
        }
      >
        {creditsRemaining !== undefined && creditsRemaining < 5 && (
          <Alert variant="warning" className="mb-3" title="Insufficient credits">
            You need at least 5 AI credits to generate a preview. Upgrade your plan or purchase credits to continue.
          </Alert>
        )}
        {previewError && (
          <Alert variant="destructive" className="mb-3" title="Preview failed">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs">{previewError}</span>
              <Button type="button" size="sm" variant="outline" leftIcon={<RefreshCw />} onClick={handleGeneratePreview}>
                Retry
              </Button>
            </div>
          </Alert>
        )}
        {previewResult ? (
          <div className="grid gap-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <MetricBar label="Voice Match" value={previewResult.metrics.voiceMatch} />
              <MetricBar label="Naturalness" value={previewResult.metrics.naturalness} />
              <MetricBar label="Clarity" value={previewResult.metrics.clarity} />
              <MetricBar label="Emotion" value={previewResult.metrics.emotion} />
              <MetricBar label="Noise Score" value={previewResult.metrics.noiseScore} />
            </div>
            {previewResult.recommendations.length > 0 && (
              <Alert variant="info" title="Quality suggestions">
                <ul className="list-disc pl-4 text-xs">
                  {previewResult.recommendations.map((r, i) => <li key={i}>{r}</li>)}
                </ul>
              </Alert>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Click &ldquo;Generate preview&rdquo; to evaluate your current voice customization settings.</p>
        )}
      </SectionCard>

      {/* Phase 7: Assign Presets to AI Agents */}
      <SectionCard
        title="Assign preset to AI agents"
        description="Connect a saved voice preset to one or multiple organization AI agents so they use it during calls."
        action={<Bot className="size-4 text-primary" aria-hidden />}
      >
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select preset to assign"
              value={assignPresetId}
              onChange={(e) => setAssignPresetId(e.target.value)}
              className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="">Choose a saved preset…</option>
              {(presets.data ?? []).map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <Button
              type="button"
              size="sm"
              loading={studio.assignPreset.isPending}
              disabled={!assignPresetId || selectedAgentIds.length === 0}
              onClick={() => void studio.assignPreset.mutateAsync({ presetId: assignPresetId, agentIds: selectedAgentIds })}
            >
              Assign to selected ({selectedAgentIds.length})
            </Button>
          </div>
          {agents.data && agents.data.length > 0 ? (
            <div className="divide-y divide-border rounded-lg border border-border">
              {agents.data.map((a) => {
                const checked = selectedAgentIds.includes(a.id);
                return (
                  <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                    <label className="flex cursor-pointer items-center gap-2.5">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(v) =>
                          setSelectedAgentIds((prev) => (v ? [...prev, a.id] : prev.filter((id) => id !== a.id)))
                        }
                      />
                      <span className="font-medium">{a.name}</span>
                      {a.role && <span className="text-xs text-muted-foreground">({a.role})</span>}
                    </label>
                    <div className="flex items-center gap-2">
                      {a.assignedPresetName ? (
                        <>
                          <Badge variant="soft">{a.assignedPresetName}</Badge>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => void studio.unassignAgent.mutateAsync(a.id)}
                          >
                            Remove
                          </Button>
                        </>
                      ) : (
                        <span className="text-xs text-muted-foreground">Default voice</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No AI agents created yet. Create an AI agent first to assign a voice preset.</p>
          )}
        </div>
      </SectionCard>

      {/* Phases 10 & 11: Version History + Export / Import JSON */}
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard
          title="Version history"
          description="Save snapshots of your settings, compare changes, or restore any previous version."
          action={
            <Button type="button" size="sm" variant="outline" leftIcon={<History />} onClick={saveVersionSnapshot}>
              Save version
            </Button>
          }
        >
          {versions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No versions saved yet.</p>
          ) : (
            <div className="grid gap-2">
              {versions.map((v) => (
                <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
                  <div>
                    <p className="font-semibold text-foreground">{v.label}</p>
                    <p className="text-muted-foreground">{formatDateTime(v.createdAt)}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button type="button" size="sm" variant="ghost" onClick={() => setCompareId(compareId === v.id ? null : v.id)}>
                      {compareId === v.id ? "Hide diff" : "Compare"}
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => onApplySettings(v.settings)}>
                      Restore
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Delete version"
                      onClick={() => persistVersions(versions.filter((x) => x.id !== v.id))}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
              {compared && (
                <div className="mt-2 rounded-lg bg-muted/40 p-2.5 text-xs">
                  <p className="font-semibold">Comparing current vs {compared.label}:</p>
                  <p className="mt-1 text-muted-foreground">
                    Pitch: {settings.pitch} vs {compared.settings.pitch} · Speed: {settings.speed}× vs {compared.settings.speed}× · Tone: {settings.tone} vs {compared.settings.tone}
                  </p>
                </div>
              )}
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="Export & import presets"
          description="Download your current or selected preset as JSON, or import a validated preset JSON file."
        >
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" leftIcon={<Download />} onClick={handleExportJson}>
              Export JSON
            </Button>
            <Button type="button" variant="outline" leftIcon={<Upload />} loading={studio.importPreset.isPending} onClick={() => importInputRef.current?.click()}>
              Import JSON
            </Button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(e) => {
                void handleImportJson(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
          {studio.importPreset.error && (
            <Alert variant="destructive" className="mt-3" title="Import failed">
              {studio.importPreset.error.message}
            </Alert>
          )}
        </SectionCard>
      </div>

      {/* Phase 13: Activity Logs */}
      <SectionCard
        title="Activity history"
        description="Recent recordings, uploads, previews, preset changes, agent assignments, and exports."
        action={<Activity className="size-4 text-primary" aria-hidden />}
      >
        {activity.data && activity.data.length > 0 ? (
          <div className="max-h-56 overflow-y-auto divide-y divide-border rounded-lg border border-border text-xs">
            {activity.data.slice(0, 15).map((log) => {
              const label = typeof log.after?.activityAction === "string" ? log.after.activityAction : log.action;
              return (
                <div key={log.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <span className="font-medium text-foreground">{label.replace(/_/g, " ")}</span>
                  <span className="text-muted-foreground">{formatDateTime(log.createdAt)}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No voice customization activity recorded yet.</p>
        )}
      </SectionCard>
    </div>
  );
}
