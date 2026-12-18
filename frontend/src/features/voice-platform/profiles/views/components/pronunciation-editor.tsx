import { branding } from "@/config/branding";
import * as React from "react";
import { Button, Checkbox, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from "@wavenexa/ui";
import { BookA, Plus, Trash2 } from "lucide-react";
import type { PronunciationRule } from "@/features/voice-platform/shared";

const newRule = (): PronunciationRule => ({
  id: `pr_new_${Math.random().toString(36).slice(2, 10)}`,
  term: "",
  replacement: "",
  type: "alias",
  alphabet: null,
  caseSensitive: false,
});

/**
 * Pronunciation rules: term → replacement, as an alias ("gavox A I") or a phoneme string (IPA /
 * CMU). Used by voice profiles and the global dictionary in Voice Settings.
 */
export function PronunciationEditor({
  value,
  onChange,
  disabled,
  errors = {},
  errorPrefix = "pronunciation",
  max = 100,
}: {
  value: PronunciationRule[];
  onChange: (rules: PronunciationRule[]) => void;
  disabled?: boolean;
  /** Field errors from the API, keyed like `pronunciation.2.term`. */
  errors?: Record<string, string>;
  errorPrefix?: string;
  max?: number;
}) {
  const baseId = React.useId();
  const update = (i: number, patch: Partial<PronunciationRule>) => onChange(value.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const remove = (i: number) => onChange(value.filter((_, j) => j !== i));

  return (
    <div className="grid gap-3">
      {value.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-4 py-6 text-center">
          <BookA className="size-5 text-muted-foreground" aria-hidden />
          <p className="text-sm text-muted-foreground">No pronunciation rules. Add one to teach the voice brand names, acronyms or jargon.</p>
        </div>
      ) : (
        <ul className="grid gap-2.5">
          {value.map((r, i) => {
            const id = `${baseId}-${i}`;
            const termErr = errors[`${errorPrefix}.${i}.term`];
            const replErr = errors[`${errorPrefix}.${i}.replacement`];
            return (
              <li key={r.id} className="grid gap-2 rounded-xl border border-border bg-muted/20 p-3">
                <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <div className="grid gap-1">
                    <label htmlFor={`${id}-term`} className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Written as
                    </label>
                    <Input id={`${id}-term`} size="sm" value={r.term} disabled={disabled} placeholder={branding.name} aria-invalid={!!termErr} onChange={(e) => update(i, { term: e.target.value })} />
                    {termErr && <p className="text-2xs text-destructive">{termErr}</p>}
                  </div>
                  <div className="grid gap-1">
                    <label htmlFor={`${id}-repl`} className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {r.type === "phoneme" ? `Phonemes (${(r.alphabet ?? "ipa").toUpperCase()})` : "Say it as"}
                    </label>
                    <Input
                      id={`${id}-repl`}
                      size="sm"
                      value={r.replacement}
                      disabled={disabled}
                      placeholder={r.type === "phoneme" ? "ˈweɪv ˈnɛksə" : "gavox A I"}
                      aria-invalid={!!replErr}
                      className={cn(r.type === "phoneme" && "font-mono")}
                      onChange={(e) => update(i, { replacement: e.target.value })}
                    />
                    {replErr && <p className="text-2xs text-destructive">{replErr}</p>}
                  </div>
                  <Button type="button" size="icon-sm" variant="ghost" className="self-end text-muted-foreground hover:text-destructive" disabled={disabled} onClick={() => remove(i)} aria-label={`Remove rule ${r.term || i + 1}`}>
                    <Trash2 />
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={r.type} disabled={disabled} onValueChange={(v) => update(i, { type: v as PronunciationRule["type"], alphabet: v === "phoneme" ? (r.alphabet ?? "ipa") : null })}>
                    <SelectTrigger size="sm" className="w-32" aria-label="Rule type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="alias">Alias</SelectItem>
                      <SelectItem value="phoneme">Phoneme</SelectItem>
                    </SelectContent>
                  </Select>
                  {r.type === "phoneme" && (
                    <Select value={r.alphabet ?? "ipa"} disabled={disabled} onValueChange={(v) => update(i, { alphabet: v as "ipa" | "cmu" })}>
                      <SelectTrigger size="sm" className="w-28" aria-label="Phoneme alphabet">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ipa">IPA</SelectItem>
                        <SelectItem value="cmu">CMU</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Checkbox checked={r.caseSensitive} disabled={disabled} onCheckedChange={(c) => update(i, { caseSensitive: c === true })} />
                    Case-sensitive
                  </label>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!disabled && (
        <Button type="button" size="sm" variant="outline" leftIcon={<Plus />} className="justify-self-start" disabled={value.length >= max} onClick={() => onChange([...value, newRule()])}>
          Add rule
        </Button>
      )}
    </div>
  );
}
