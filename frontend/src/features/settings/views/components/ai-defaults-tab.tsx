import { branding } from "@/config/branding";
import * as React from "react";
import { z } from "zod";
import { Alert, Button, Skeleton, Textarea, cn } from "@wavenexa/ui";
import { Check, RotateCcw } from "lucide-react";
import { ErrorState, FormBuilder, SectionCard, humanize, useCan, useConfirm, type FieldConfig } from "@/shared";
import { useReferenceOptions } from "@/features/organization/services/hooks/use-reference-options";
import { useAiSettings, useAiSettingsOptions, useSettingsMutations } from "@/features/settings/services/api";
import type { AiSettingsOptions } from "@/features/settings/models/types";

function buildSchema(o: AiSettingsOptions) {
  const l = o.limits;
  return z.object({
    aiDefaultModel: z.enum(o.models.map((m) => m.id) as [string, ...string[]], { error: "Choose a model" }),
    aiTemperature: z.number().min(l.temperature.min).max(l.temperature.max),
    aiMaxOutputTokens: z
      .number({ error: "Enter a number of tokens" })
      .int("Use a whole number")
      .min(l.maxOutputTokens.min, `Use at least ${l.maxOutputTokens.min}`)
      .max(l.maxOutputTokens.max, `Use at most ${l.maxOutputTokens.max.toLocaleString()}`),
    aiResponseLanguage: z.string({ error: "Choose a language" }).min(2, "Choose a language"),
    aiTone: z.enum(o.tones as [string, ...string[]]),
    aiDataRetentionDays: z
      .number({ error: "Enter a number of days" })
      .int("Use a whole number")
      .min(l.dataRetentionDays.min, `Use at least ${l.dataRetentionDays.min}`)
      .max(l.dataRetentionDays.max, `Use at most ${l.dataRetentionDays.max}`),
    aiPiiRedaction: z.boolean(),
    defaultSystemPrompt: z.string().max(l.systemPromptMaxLength, `Keep the prompt under ${l.systemPromptMaxLength.toLocaleString()} characters`),
    promptGuardrails: z.array(z.string()).max(l.guardrailsMax, `Add at most ${l.guardrailsMax} guardrails`),
    handoffMessage: z.string().trim().min(1, "Enter the hand-off message").max(l.handoffMessageMaxLength, `Keep it under ${l.handoffMessageMaxLength} characters`),
  });
}
type Values = z.input<ReturnType<typeof buildSchema>>;

const TONE_HINTS: Record<string, string> = {
  professional: "Clear and courteous",
  friendly: "Warm and conversational",
  concise: "Short, to the point",
  empathetic: "Acknowledges feelings first",
};

/** Organization-wide defaults that AI features inherit. Values are stored here; nothing calls a model. */
export function AiDefaultsTab() {
  const options = useAiSettingsOptions();
  const settings = useAiSettings();
  const ref = useReferenceOptions();
  const canEdit = useCan("settings:update");
  const confirm = useConfirm();
  const { updateAi, resetAi } = useSettingsMutations();
  const schema = React.useMemo(() => (options.data ? buildSchema(options.data) : null), [options.data]);

  if (options.isLoading || settings.isLoading) return <Skeleton className="h-[40rem] rounded-2xl" />;
  const error = options.error ?? settings.error;
  if (error || !options.data || !settings.data || !schema) {
    return (
      <ErrorState
        error={error}
        onRetry={() => {
          void options.refetch();
          void settings.refetch();
        }}
      />
    );
  }
  const o = options.data;
  const s = settings.data;
  const l = o.limits;
  const disabled = !canEdit;

  const fields: FieldConfig<Values>[] = [
    {
      name: "aiDefaultModel",
      label: "Default model",
      type: "custom",
      wide: true,
      render: ({ value, onChange, id }) => (
        <div id={id} role="radiogroup" aria-label="Default model" className="grid gap-2 sm:grid-cols-2">
          {o.models.map((m) => {
            const selected = value === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={disabled}
                onClick={() => onChange(m.id)}
                className={cn(
                  "flex items-start gap-3 rounded-xl border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                  selected ? "border-primary bg-primary-soft/40 ring-1 ring-primary" : "border-border hover:bg-muted/50",
                )}
              >
                <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border", selected ? "border-primary bg-primary text-primary-foreground" : "border-input")}>
                  {selected && <Check className="size-3" />}
                </span>
                <span className="grid gap-0.5">
                  <span className="text-sm font-semibold">{m.name}</span>
                  <span className="text-xs text-muted-foreground">{m.description}</span>
                </span>
              </button>
            );
          })}
        </div>
      ),
    },
    {
      name: "aiTemperature",
      label: "Temperature",
      type: "custom",
      description: "Lower is more predictable; higher is more varied.",
      render: ({ value, onChange, id }) => {
        const v = typeof value === "number" ? value : 0;
        return (
          <div className="flex items-center gap-3">
            <input
              id={id}
              type="range"
              min={l.temperature.min}
              max={l.temperature.max}
              step={l.temperature.step}
              value={v}
              disabled={disabled}
              onChange={(e) => onChange(Number(e.target.value))}
              className="h-2 w-full cursor-pointer accent-primary disabled:cursor-not-allowed"
              aria-valuetext={v.toFixed(2)}
            />
            <span className="w-12 rounded-lg border border-border px-2 py-1 text-center font-mono text-sm tabular-nums">{v.toFixed(2)}</span>
          </div>
        );
      },
    },
    {
      name: "aiMaxOutputTokens",
      label: "Max response length (tokens)",
      type: "number",
      min: l.maxOutputTokens.min,
      max: l.maxOutputTokens.max,
      description: `${l.maxOutputTokens.min}–${l.maxOutputTokens.max.toLocaleString()} tokens. About 750 words per 1,000 tokens.`,
      disabled,
    },
    {
      name: "aiResponseLanguage",
      label: "Response language",
      type: "combobox",
      options: ref.languages,
      placeholder: ref.loading ? "Loading languages…" : "Choose a language",
      description: "Used when the customer's language is unknown.",
      disabled,
    },
    {
      name: "aiTone",
      label: "Tone",
      type: "select",
      options: o.tones.map((t) => ({ value: t, label: `${humanize(t)}${TONE_HINTS[t] ? ` — ${TONE_HINTS[t]}` : ""}` })),
      disabled,
    },
    {
      name: "aiDataRetentionDays",
      label: "Conversation retention (days)",
      type: "number",
      min: l.dataRetentionDays.min,
      max: l.dataRetentionDays.max,
      description: "How long AI conversation transcripts are kept.",
      disabled,
    },
    {
      name: "aiPiiRedaction",
      label: "Redact personal data",
      type: "switch",
      description: "Mask emails, phone numbers and card numbers before they are stored or sent to a model.",
      disabled,
    },
    {
      name: "defaultSystemPrompt",
      label: "Default system prompt",
      type: "custom",
      wide: true,
      render: ({ value, onChange, id, invalid }) => {
        const text = typeof value === "string" ? value : "";
        const over = text.length > l.systemPromptMaxLength;
        return (
          <div className="grid gap-1">
            <Textarea
              id={id}
              rows={8}
              value={text}
              disabled={disabled}
              invalid={invalid}
              onChange={(e) => onChange(e.target.value)}
              placeholder="You are the assistant for Acme. Answer questions about our products politely and accurately…"
              className="font-mono text-sm"
            />
            <p className={cn("text-right text-xs tabular-nums", over ? "font-semibold text-destructive" : "text-muted-foreground")} aria-live="polite">
              {text.length.toLocaleString()} / {l.systemPromptMaxLength.toLocaleString()} characters
            </p>
          </div>
        );
      },
    },
    {
      name: "promptGuardrails",
      label: "Guardrails",
      type: "tags",
      wide: true,
      placeholder: "Never share internal pricing",
      description: `Rules every AI reply must follow. Press Enter after each (up to ${l.guardrailsMax}, ${l.guardrailMaxLength} characters each).`,
      validateTag: (g) => (g.length > l.guardrailMaxLength ? `Keep each guardrail under ${l.guardrailMaxLength} characters` : null),
      disabled,
    },
    {
      name: "handoffMessage",
      label: "Hand-off message",
      type: "textarea",
      rows: 2,
      wide: true,
      description: "What the assistant says when it passes the conversation to a person.",
      disabled,
    },
  ];

  return (
    <SectionCard
      title="AI defaults"
      description="Organization-wide defaults for AI features. Each feature can override them."
      action={
        canEdit && (
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<RotateCcw />}
            onClick={() =>
              confirm({
                title: "Restore the default AI settings?",
                description: `The model, tone, limits, prompt, guardrails and hand-off message go back to ${branding.name}'s defaults.`,
                confirmLabel: "Restore defaults",
                destructive: true,
                onConfirm: () => resetAi.mutateAsync(),
              })
            }
          >
            Restore defaults
          </Button>
        )
      }
    >
      <Alert variant="neutral">
        These settings are stored for the AI features of your workspace to use. Changing them here does not call or bill any model.
      </Alert>
      <FormBuilder
        schema={schema}
        columns={2}
        resetKey={s.updatedAt ?? "defaults"}
        defaultValues={{
          aiDefaultModel: s.aiDefaultModel,
          aiTemperature: s.aiTemperature,
          aiMaxOutputTokens: s.aiMaxOutputTokens,
          aiResponseLanguage: s.aiResponseLanguage,
          aiTone: s.aiTone,
          aiDataRetentionDays: s.aiDataRetentionDays,
          aiPiiRedaction: s.aiPiiRedaction,
          defaultSystemPrompt: s.defaultSystemPrompt,
          promptGuardrails: s.promptGuardrails,
          handoffMessage: s.handoffMessage,
        }}
        fields={fields}
        hideFooter={!canEdit}
        submitLabel="Save AI defaults"
        onSubmit={(v) => updateAi.mutateAsync(v)}
      />
    </SectionCard>
  );
}
