import * as React from "react";
import { Button, FormField, Input, Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, Textarea, cn } from "@wavenexa/ui";
import { Lock } from "lucide-react";
import { type ApiError } from "@/services/api/client";
import { AgentMultiPicker, KNOWLEDGE_TYPES, type KnowledgeSourceType } from "@/features/voice-platform/shared";
import { useKnowledgeMutations } from "@/features/voice-platform/knowledge/services/api";
import { KNOWLEDGE_TYPE_SPECS } from "@/features/voice-platform/knowledge/models/constants";
import { KNOWLEDGE_ICONS } from "./knowledge-icons";

const isUrl = (s: string) => /^https?:\/\/[^\s/$.?#][^\s]*$/i.test(s);

/** Drawer to add a knowledge source: type picker, then the type's own fields (never credentials). */
export function AddSourceSheet({ open, onOpenChange, defaultType }: { open: boolean; onOpenChange: (o: boolean) => void; defaultType?: KnowledgeSourceType }) {
  const { create } = useKnowledgeMutations();
  const [type, setType] = React.useState<KnowledgeSourceType>(defaultType ?? "knowledge_base");
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [config, setConfig] = React.useState<Record<string, string>>({});
  const [agentIds, setAgentIds] = React.useState<string[]>([]);
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    if (open) {
      setType(defaultType ?? "knowledge_base");
      setName("");
      setDescription("");
      setConfig({});
      setAgentIds([]);
      setErrors({});
    }
  }, [open, defaultType]);

  const spec = KNOWLEDGE_TYPE_SPECS[type];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = "Enter a name (at least 2 characters).";
    for (const f of spec.fields) {
      const v = (config[f.key] ?? "").trim();
      if (f.required && !v) next[f.key] = `${f.label} is required.`;
      else if (v && f.kind === "url" && !isUrl(v)) next[f.key] = "Enter a valid http(s) URL.";
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    const cfg = Object.fromEntries(spec.fields.map((f) => [f.key, (config[f.key] ?? "").trim()]).filter(([, v]) => v));
    create.mutate(
      { name: name.trim(), type, description: description.trim(), config: cfg, agentIds },
      {
        onSuccess: () => onOpenChange(false),
        onError: (err: ApiError) => {
          const d = err.details;
          if (d && typeof d === "object") {
            const fieldErrors: Record<string, string> = {};
            for (const [k, v] of Object.entries(d)) if (Array.isArray(v)) fieldErrors[k.replace(/^config\./, "")] = String(v[0]);
            setErrors(fieldErrors);
          }
        },
      },
    );
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-lg">
        <SheetHeader className="border-b border-border">
          <SheetTitle>Add knowledge source</SheetTitle>
          <SheetDescription>Connect content your voice agents can search to give grounded answers.</SheetDescription>
        </SheetHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate>
          <div className="grid flex-1 content-start gap-5 overflow-y-auto p-5 scrollbar-thin">
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm font-semibold">Source type</legend>
              <div role="radiogroup" aria-label="Source type" className="grid grid-cols-2 gap-2">
                {KNOWLEDGE_TYPES.map((t) => {
                  const Icon = KNOWLEDGE_ICONS[t.value];
                  const on = t.value === type;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => {
                        setType(t.value);
                        setErrors({});
                      }}
                      className={cn(
                        "flex min-w-0 items-center gap-2 rounded-xl border p-2.5 text-left text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30",
                        on ? "border-primary bg-primary/5 text-primary ring-1 ring-primary/30" : "border-border hover:-translate-y-0.5 hover:border-primary/40",
                      )}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden />
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">{spec.description}</p>
            </fieldset>

            <FormField label="Name" required error={errors.name}>
              <Input id="ks-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="e.g. Help Center" />
            </FormField>
            <FormField label="Description">
              <Textarea id="ks-description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} rows={2} placeholder="What's in this source and when agents should use it" />
            </FormField>

            {spec.fields.map((f) => (
              <FormField key={`${type}-${f.key}`} label={f.label} required={f.required} description={f.hint} error={errors[f.key]}>
                <Input
                  id={`ks-${f.key}`}
                  type={f.kind === "url" ? "url" : "text"}
                  inputMode={f.kind === "url" ? "url" : undefined}
                  value={config[f.key] ?? ""}
                  onChange={(e) => setConfig((c) => ({ ...c, [f.key]: e.target.value }))}
                  placeholder={f.placeholder}
                  maxLength={1000}
                />
              </FormField>
            ))}

            {(type === "database" || type === "api") && (
              <p className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                <Lock className="mt-px size-3.5 shrink-0" aria-hidden />
                Credentials are never stored here. An admin configures the connection securely in the integration; this source only records what agents may read.
              </p>
            )}

            <FormField label="Connect agents" description="Agents that can search this source. You can change this later.">
              <AgentMultiPicker id="ks-agents" value={agentIds} onChange={setAgentIds} />
            </FormField>
          </div>
          <SheetFooter className="flex-row justify-end border-t border-border">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending}>
              Add source
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
