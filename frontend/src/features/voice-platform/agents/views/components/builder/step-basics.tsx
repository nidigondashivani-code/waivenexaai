import { motion } from "framer-motion";
import { FormField, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea, cn } from "@wavenexa/ui";
import { Check, Smile, Type } from "lucide-react";
import { useSectors } from "@/features/voice-platform/sectors/services/api";
import { AGENT_TEMPLATES, AgentAvatarTile, type AgentTemplate } from "@/features/voice-platform/shared";
import { AVATAR_COLORS, AVATAR_EMOJIS } from "@/features/voice-platform/agents/models/constants";
import { TemplateIcon } from "../agent-icons";
import { FieldGroup, type StepProps } from "./fields";

/*
 * Step 1 of the agent builder lives in its own module: it is the step every new agent opens on, so
 * the builder imports it eagerly while steps 2–10 are code-split.
 */

const NONE = "none";

/* ---------------------------------------------------------- 1 Basic information */

export function BasicsStep({ form, set, errors, sector }: StepProps) {
  const { data: sectors, isLoading } = useSectors();
  const everySector = sectors?.everySector ?? false;
  // An agent shared from another sector still shows where it belongs.
  const options = sectors?.items ?? [];
  const listed = sector && !options.some((d) => d.id === sector.id) ? [sector, ...options] : options;
  const initials = form.avatar.kind === "initials" ? form.avatar.value : "";

  const changeTemplate = (value: AgentTemplate) => {
    const prev = AGENT_TEMPLATES.find((t) => t.value === form.template);
    const next = AGENT_TEMPLATES.find((t) => t.value === value)!;
    // Replace role / category / description only while they still hold the previous template's defaults.
    set({
      template: value,
      role: !form.role || form.role === prev?.role ? next.role : form.role,
      businessCategory: !form.businessCategory || form.businessCategory === prev?.category ? next.category : form.businessCategory,
      description: !form.description || form.description === prev?.description ? (value === "custom" ? "" : next.description) : form.description,
    });
  };

  return (
    <div className="grid gap-6">
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <FormField label="Agent name" required error={errors.name} description="What the agent calls itself on calls.">
          <Input id="agent-name" value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Maya" maxLength={60} autoFocus={!form.name} />
        </FormField>
        <FormField label="Template" description="The business module this agent is built from.">
          <Select value={form.template} onValueChange={(v) => changeTemplate(v as AgentTemplate)}>
            <SelectTrigger id="agent-template" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {AGENT_TEMPLATES.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  <span className="flex items-center gap-2">
                    <TemplateIcon template={t.value} className="size-3.5 text-muted-foreground" />
                    {t.label}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      </div>

      <FormField label="Description" description="Internal note for your team: what this agent handles.">
        <Textarea id="agent-description" value={form.description} onChange={(e) => set({ description: e.target.value })} rows={2} maxLength={500} placeholder="Answers inbound calls and routes callers…" />
      </FormField>

      <FieldGroup title="Avatar" description="Shown in the dashboard, transcripts and the website widget.">
        <div className="flex flex-col gap-4 rounded-2xl border border-border bg-muted/20 p-4 sm:flex-row sm:items-start">
          <motion.div key={`${form.avatar.kind}${form.avatar.value}${form.avatar.color}`} initial={{ scale: 0.9, opacity: 0.6 }} animate={{ scale: 1, opacity: 1 }} className="self-center sm:self-start">
            <AgentAvatarTile avatar={form.avatar} name={form.name || "AI"} size="lg" />
          </motion.div>
          <div className="grid min-w-0 flex-1 gap-3">
            <div className="inline-flex w-fit rounded-lg border border-border bg-card p-0.5" role="radiogroup" aria-label="Avatar style">
              {(
                [
                  ["initials", "Initials", <Type key="t" className="size-3.5" />],
                  ["emoji", "Emoji", <Smile key="s" className="size-3.5" />],
                ] as const
              ).map(([kind, label, icon]) => (
                <button
                  key={kind}
                  type="button"
                  role="radio"
                  aria-checked={form.avatar.kind === kind}
                  onClick={() => set({ avatar: { ...form.avatar, kind, value: kind === "emoji" ? AVATAR_EMOJIS[0] : "" } })}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30",
                    form.avatar.kind === kind ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {icon}
                  {label}
                </button>
              ))}
            </div>
            {form.avatar.kind === "initials" ? (
              <FormField label="Initials" error={errors.avatar} description="Leave empty to use the name's initials.">
                <Input id="agent-initials" value={initials} onChange={(e) => set({ avatar: { ...form.avatar, value: e.target.value.toUpperCase().slice(0, 2) } })} placeholder="MA" className="w-24 uppercase" maxLength={2} />
              </FormField>
            ) : (
              <div role="radiogroup" aria-label="Emoji" className="flex flex-wrap gap-1.5">
                {AVATAR_EMOJIS.map((e) => (
                  <button
                    key={e}
                    type="button"
                    role="radio"
                    aria-checked={form.avatar.value === e}
                    aria-label={`Emoji ${e}`}
                    onClick={() => set({ avatar: { ...form.avatar, value: e } })}
                    className={cn(
                      "grid size-9 place-items-center rounded-lg border text-lg transition-all focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30",
                      form.avatar.value === e ? "border-primary bg-primary/10 ring-1 ring-primary/30" : "border-border bg-card hover:-translate-y-0.5 hover:border-primary/40",
                    )}
                  >
                    {e}
                  </button>
                ))}
              </div>
            )}
            <div>
              <Label className="mb-2 block text-xs text-muted-foreground">Color</Label>
              <div role="radiogroup" aria-label="Avatar color" className="flex flex-wrap gap-2">
                {AVATAR_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={form.avatar.color === c}
                    aria-label={`Color ${c}`}
                    onClick={() => set({ avatar: { ...form.avatar, color: c } })}
                    className={cn(
                      "grid size-7 place-items-center rounded-full ring-offset-2 ring-offset-background transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
                      form.avatar.color === c && "ring-2 ring-foreground/70",
                    )}
                    style={{ background: c }}
                  >
                    {form.avatar.color === c && <Check className="size-3.5 text-white" aria-hidden />}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </FieldGroup>

      <div className="grid gap-5 md:grid-cols-3">
        <FormField label="Department" error={errors.departmentId} description={everySector ? "The people of this department can manage the agent." : "The sector this agent works for."}>
          <Select value={form.departmentId ?? NONE} onValueChange={(v) => set({ departmentId: v === NONE ? null : v })} disabled={isLoading}>
            <SelectTrigger id="agent-department" className="w-full">
              <SelectValue placeholder="No department" />
            </SelectTrigger>
            <SelectContent>
              {(everySector || !form.departmentId) && <SelectItem value={NONE}>No department</SelectItem>}
              {listed.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FormField label="Role">
          <Input id="agent-role" value={form.role} onChange={(e) => set({ role: e.target.value })} placeholder="Front desk receptionist" maxLength={80} />
        </FormField>
        <FormField label="Business category">
          <Input id="agent-category" value={form.businessCategory} onChange={(e) => set({ businessCategory: e.target.value })} placeholder="Front office" maxLength={80} />
        </FormField>
      </div>
    </div>
  );
}
