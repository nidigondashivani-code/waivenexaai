import * as React from "react";
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  Label,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  cn,
} from "@wavenexa/ui";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, Globe2, Lock, Mic, ShieldCheck, Sparkles, UploadCloud, Users, Zap, Gem } from "lucide-react";
import { ComboBox } from "@/shared/views/components/pickers";
import { MemberMultiPicker } from "@/shared/views/components/member-picker";
import { ChoiceGroup } from "@/features/voice-platform/shared/views/components/controls";
import { DemoPill } from "@/features/voice-platform/shared/views/components/visuals";
import { VOICE_ACCENTS, VOICE_LANGUAGES, languageOptions } from "@/features/voice-platform/shared/models/constants";
import type { VoiceClone } from "@/features/voice-platform/shared/models/types";
import { useCloneMutations, useCloningCapabilities, type CreateCloneInput } from "@/features/voice-platform/cloning/services/api";
import { CLONE_LIMITS } from "@/features/voice-platform/cloning/models/constants";
import { DurationMeter, SampleDropzone, SampleList, acceptableFiles, useSampleDrafts } from "./samples";
import { SampleRecorder } from "./sample-recorder";

const STEPS = [
  { title: "Details", description: "Name the voice and describe the speaker." },
  { title: "Audio samples", description: "Upload or record clean speech." },
  { title: "Consent & access", description: "Confirm consent and choose who can use it." },
] as const;

type Details = Pick<CreateCloneInput, "name" | "description" | "type" | "language" | "gender" | "accent">;
type Access = Pick<CreateCloneInput, "speakerName" | "consent" | "visibility" | "userIds" | "removeBackgroundNoise">;

const EMPTY_DETAILS: Details = { name: "", description: "", type: "instant", language: null, gender: null, accent: null };
const EMPTY_ACCESS: Access = { speakerName: "", consent: false, visibility: "private", userIds: [], removeBackgroundNoise: true };

const accentOptions = VOICE_ACCENTS.map((a) => ({ value: a, label: a }));
const langOptions = languageOptions(VOICE_LANGUAGES);

/** Three-step wizard: details → audio samples (upload / record) → consent & permissions → create. */
export function CreateCloneDialog({ open, onOpenChange, onCreated, departmentId }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated?: (c: VoiceClone) => void; departmentId?: string }) {
  const reduce = useReducedMotion();
  const caps = useCloningCapabilities();
  const { create } = useCloneMutations();
  const drafts = useSampleDrafts();
  const [step, setStep] = React.useState(0);
  const [details, setDetails] = React.useState<Details>(EMPTY_DETAILS);
  const [access, setAccess] = React.useState<Access>(EMPTY_ACCESS);
  const [tab, setTab] = React.useState("upload");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const requireConsent = caps.data?.requireConsent ?? true;
  const live = caps.data?.mode === "live";
  const { clear } = drafts;

  // Start fresh every time the dialog opens.
  React.useEffect(() => {
    if (!open) return;
    setStep(0);
    setDetails(EMPTY_DETAILS);
    setAccess(EMPTY_ACCESS);
    setErrors({});
    setTab("upload");
    clear();
  }, [open, clear]);

  const validate = (s: number): boolean => {
    const e: Record<string, string> = {};
    if (s === 0) {
      const n = details.name.trim();
      if (n.length < 2) e.name = "Use at least 2 characters.";
      else if (n.length > 80) e.name = "Use 80 characters or fewer.";
      if (details.description.length > 500) e.description = "Use 500 characters or fewer.";
    }
    if (s === 1) {
      if (!drafts.samples.length) e.samples = "Add at least one audio sample.";
      else if (drafts.samples.some((x) => x.durationSec === null) && drafts.totalSec === 0) e.samples = "We couldn't read these files' durations. Try another format.";
      else if (drafts.totalSec > 0 && drafts.totalSec < CLONE_LIMITS.minSeconds) e.samples = `Add at least ${CLONE_LIMITS.minSeconds} seconds of speech.`;
    }
    if (s === 2) {
      if (requireConsent && !access.consent) e.consent = "Consent is required by your organization's policy.";
      if (requireConsent && !access.speakerName.trim()) e.speakerName = "Enter the speaker's full name.";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const next = () => validate(step) && setStep((s) => Math.min(STEPS.length - 1, s + 1));
  const back = () => {
    setErrors({});
    setStep((s) => Math.max(0, s - 1));
  };

  const submit = () => {
    if (![0, 1, 2].every((s) => validate(s))) return;
    create.mutate(
      { ...details, ...access, name: details.name.trim(), description: details.description.trim(), speakerName: access.speakerName.trim(), samples: drafts.samples, departmentId },
      {
        onSuccess: (c) => {
          onOpenChange(false);
          onCreated?.(c);
        },
      },
    );
  };

  const addFiles = (files: File[]) => {
    const ok = acceptableFiles(files, { count: drafts.samples.length, bytes: drafts.totalBytes });
    if (ok.length) {
      setErrors((e) => ({ ...e, samples: "" }));
      void drafts.add(ok, "upload");
    }
  };

  const recordings = drafts.samples.filter((s) => s.source === "recording").length;

  return (
    <Dialog open={open} onOpenChange={(o) => !create.isPending && onOpenChange(o)}>
      <DialogContent size="lg" className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            Create a voice clone {!live && caps.data && <DemoPill>Simulated</DemoPill>}
          </DialogTitle>
          <DialogDescription>{STEPS[step]!.description}</DialogDescription>
        </DialogHeader>

        {/* Stepper */}
        <ol className="grid grid-cols-3 gap-2" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li key={s.title} aria-current={i === step ? "step" : undefined} className="min-w-0">
              <div className={cn("h-1.5 rounded-full transition-colors", i <= step ? "bg-primary" : "bg-muted")} />
              <p className={cn("mt-1.5 truncate text-xs font-medium", i === step ? "text-foreground" : "text-muted-foreground")}>
                <span className="tabular-nums">{i + 1}.</span> {s.title}
              </p>
            </li>
          ))}
        </ol>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step}
            initial={reduce ? false : { opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, x: -12 }}
            transition={{ duration: 0.18 }}
            className="grid min-w-0 gap-5"
          >
            {step === 0 && (
              <>
                <FormField label="Voice name" required error={errors.name || undefined}>
                  <Input value={details.name} onChange={(e) => setDetails({ ...details, name: e.target.value })} placeholder="e.g. Priya — Support lead" maxLength={80} autoFocus />
                </FormField>
                <FormField label="Description" description="Where the voice will be used and how it should sound." error={errors.description || undefined}>
                  <Textarea value={details.description} onChange={(e) => setDetails({ ...details, description: e.target.value })} rows={3} maxLength={500} placeholder="Calm, friendly voice for support callbacks." />
                </FormField>
                <div className="grid gap-2">
                  <Label>Clone type</Label>
                  <ChoiceGroup
                    label="Clone type"
                    columns={2}
                    value={details.type}
                    onChange={(type) => setDetails({ ...details, type })}
                    options={[
                      { value: "instant", label: "Instant clone", description: "Ready in seconds from 1–3 minutes of audio. Great for prototypes and internal use.", icon: <Zap className="size-4" /> },
                      { value: "professional", label: "Professional clone", description: "Fine-tuned on the provider for the closest likeness. Best with 30+ minutes of studio audio.", icon: <Gem className="size-4" /> },
                    ]}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <FormField label="Language" description="Hint; detected from audio.">
                    <ComboBox value={details.language} onChange={(language) => setDetails({ ...details, language })} options={langOptions} placeholder="Auto-detect" searchPlaceholder="Search languages…" emptyText="No languages" allowClear />
                  </FormField>
                  <FormField label="Gender">
                    <ComboBox
                      value={details.gender}
                      onChange={(gender) => setDetails({ ...details, gender })}
                      options={[
                        { value: "female", label: "Female" },
                        { value: "male", label: "Male" },
                        { value: "neutral", label: "Neutral" },
                      ]}
                      placeholder="Not set"
                      allowClear
                    />
                  </FormField>
                  <FormField label="Accent">
                    <ComboBox value={details.accent} onChange={(accent) => setDetails({ ...details, accent })} options={accentOptions} placeholder="Not set" searchPlaceholder="Search accents…" emptyText="No accents" allowClear />
                  </FormField>
                </div>
              </>
            )}

            {step === 1 && (
              <>
                <Alert variant="info" title="For the best result">
                  <ul className="list-disc space-y-0.5 pl-4">
                    <li>1–3 minutes of clean speech in total (several clips are fine).</li>
                    <li>A quiet room, no music or background voices.</li>
                    <li>One speaker only, speaking naturally at a steady distance from the mic.</li>
                  </ul>
                </Alert>
                <Tabs value={tab} onValueChange={setTab} variant="underline">
                  <TabsList aria-label="Add samples">
                    <TabsTrigger value="upload">
                      <UploadCloud className="size-4" aria-hidden /> Upload
                    </TabsTrigger>
                    <TabsTrigger value="record">
                      <Mic className="size-4" aria-hidden /> Record
                    </TabsTrigger>
                  </TabsList>
                  <TabsContent value="upload">
                    <SampleDropzone onFiles={addFiles} disabled={drafts.samples.length >= CLONE_LIMITS.maxFiles} />
                  </TabsContent>
                  <TabsContent value="record">
                    <SampleRecorder
                      index={recordings + 1}
                      onRecorded={(file, seconds) => {
                        const ok = acceptableFiles([file], { count: drafts.samples.length, bytes: drafts.totalBytes });
                        if (ok.length) {
                          setErrors((e) => ({ ...e, samples: "" }));
                          void drafts.add(ok, "recording", seconds);
                        }
                      }}
                    />
                  </TabsContent>
                </Tabs>
                <SampleList samples={drafts.samples} onRemove={drafts.remove} />
                <DurationMeter totalSec={drafts.totalSec} />
                {errors.samples && (
                  <p role="alert" className="text-sm font-medium text-destructive">
                    {errors.samples}
                  </p>
                )}
              </>
            )}

            {step === 2 && (
              <>
                <div className={cn("grid gap-4 rounded-2xl border p-4", errors.consent ? "border-destructive/50 bg-destructive/5" : "border-border bg-muted/30")}>
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <ShieldCheck className="size-4 text-primary" aria-hidden /> Speaker consent {requireConsent && <span className="text-xs font-normal text-muted-foreground">(required by policy)</span>}
                  </div>
                  <FormField label="Speaker's full name" required={requireConsent} error={errors.speakerName || undefined}>
                    <Input value={access.speakerName} onChange={(e) => setAccess({ ...access, speakerName: e.target.value })} placeholder="Whose voice is this?" maxLength={80} />
                  </FormField>
                  <label className="flex cursor-pointer items-start gap-3 text-sm">
                    <Checkbox checked={access.consent} onCheckedChange={(v) => setAccess({ ...access, consent: v === true })} className="mt-0.5" aria-invalid={!!errors.consent} aria-describedby="consent-policy" />
                    <span id="consent-policy" className="text-muted-foreground">
                      I confirm that <strong className="text-foreground">{access.speakerName.trim() || "the speaker"}</strong> has given explicit permission to clone their voice for use by this organization, and that the samples contain only their voice. Cloned voices must not be used to impersonate anyone, deceive listeners or create content the speaker hasn&apos;t agreed to. The consent is recorded with your name and the date.
                    </span>
                  </label>
                  {errors.consent && (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {errors.consent}
                    </p>
                  )}
                </div>
                <div className="grid gap-2">
                  <Label>Who can use this voice</Label>
                  <ChoiceGroup
                    label="Visibility"
                    columns={3}
                    value={access.visibility}
                    onChange={(visibility) => setAccess({ ...access, visibility })}
                    options={[
                      { value: "private", label: "Only me", description: "Plus the people you add below.", icon: <Lock className="size-4" /> },
                      { value: "team", label: "My team", description: "Shared with your colleagues.", icon: <Users className="size-4" /> },
                      { value: "organization", label: "Organization", description: "Everyone in the organization.", icon: <Globe2 className="size-4" /> },
                    ]}
                  />
                </div>
                <FormField label="Also share with" description="Specific people who can use this voice.">
                  <MemberMultiPicker value={access.userIds} onChange={(userIds) => setAccess({ ...access, userIds })} placeholder="Add people" />
                </FormField>
                <div className="flex items-start justify-between gap-4 rounded-xl border border-border p-3">
                  <div className="min-w-0">
                    <Label htmlFor="remove-noise">Remove background noise</Label>
                    <p className="text-xs text-muted-foreground">Clean up hum and room noise before training. Turn off for studio-quality audio.</p>
                  </div>
                  <Switch id="remove-noise" checked={access.removeBackgroundNoise} onCheckedChange={(removeBackgroundNoise) => setAccess({ ...access, removeBackgroundNoise })} />
                </div>
                {!live && caps.data && (
                  <Alert variant="neutral" title="Cloning is simulated">
                    No live provider is connected, so processing is simulated and previews use a demo voice. Add an ElevenLabs API key under Voice Providers to clone for real.
                  </Alert>
                )}
              </>
            )}
          </motion.div>
        </AnimatePresence>

        <DialogFooter className="flex-row flex-wrap justify-between gap-2 sm:justify-between">
          <Button type="button" variant="ghost" onClick={step === 0 ? () => onOpenChange(false) : back} disabled={create.isPending} leftIcon={step === 0 ? undefined : <ArrowLeft />}>
            {step === 0 ? "Cancel" : "Back"}
          </Button>
          {step < STEPS.length - 1 ? (
            <Button type="button" onClick={next} rightIcon={<ArrowRight />}>
              Continue
            </Button>
          ) : (
            <Button type="button" onClick={submit} loading={create.isPending} leftIcon={create.isPending ? undefined : live ? <Sparkles /> : <Check />}>
              Create clone
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
