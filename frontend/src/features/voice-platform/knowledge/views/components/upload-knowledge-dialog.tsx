import * as React from "react";
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea, cn } from "@wavenexa/ui";
import { FileText, Plus, Trash2, UploadCloud } from "lucide-react";
import { ChoiceGroup } from "@/features/voice-platform/shared/views/components/controls";
import type { VoiceKnowledgeSource } from "@/features/voice-platform/shared/models/types";
import { useKnowledgeSources } from "@/features/voice-platform/knowledge/services/api";
import { KNOWLEDGE_KINDS, useKnowledgeUpload, type KnowledgeKind, type KnowledgeUploadResult } from "@/features/voice-platform/knowledge/services/api/upload";

const ACCEPT = ".pdf,.docx,.txt,.csv,.md,.markdown,.html,.htm,.png,.jpg,.jpeg,.webp,.tiff,.bmp,.vtt,.srt";
const NEW = "new";
const MAX_FILES = 20;

type Mode = "files" | "faq" | "text";
const MODES: { value: Mode; label: string; description: string }[] = [
  { value: "files", label: "Upload files", description: "PDF, Word, CSV, text" },
  { value: "faq", label: "Write FAQs", description: "Questions and answers" },
  { value: "text", label: "Paste text", description: "Policy or product details" },
];
interface FaqRow {
  id: number;
  question: string;
  answer: string;
}
const blankFaq = (id: number): FaqRow => ({ id, question: "", answer: "" });

/**
 * Adds documents, FAQs, policies and product information to a department's knowledge, in one step:
 * the knowledge base and the source agents attach are created when needed.
 */
export function UploadKnowledgeDialog({
  open,
  onOpenChange,
  department,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The sector new knowledge belongs to; null shares it with the organization (owners). */
  department: { id: string; name: string } | null;
  onAdded?: (result: KnowledgeUploadResult, added: { faqs: boolean; documents: boolean; policies: boolean }) => void;
}) {
  const sources = useKnowledgeSources();
  const upload = useKnowledgeUpload();
  const fileInput = React.useRef<HTMLInputElement>(null);
  const nextId = React.useRef(1);
  const [target, setTarget] = React.useState<string | null>(null);
  const [name, setName] = React.useState("");
  const [mode, setMode] = React.useState<Mode>("files");
  const [kind, setKind] = React.useState<KnowledgeKind>("document");
  const [files, setFiles] = React.useState<File[]>([]);
  const [dragging, setDragging] = React.useState(false);
  const [faqs, setFaqs] = React.useState<FaqRow[]>([blankFaq(0)]);
  const [title, setTitle] = React.useState("");
  const [text, setText] = React.useState("");
  const [errors, setErrors] = React.useState<{ name?: string; content?: string }>({});
  const [result, setResult] = React.useState<KnowledgeUploadResult | null>(null);

  // Only bases this person may write to, from the same department.
  const writable = (sources.data?.items ?? []).filter((s: VoiceKnowledgeSource) => s.base && !s.base.archived && s.canEdit !== false && (s.departmentId ?? null) === (department?.id ?? null));
  const chosen = target ?? writable[0]?.id ?? NEW;
  const existing = writable.find((s) => s.id === chosen) ?? null;
  const newName = name || (department ? `${department.name} knowledge` : "Company knowledge");

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const incoming = [...list];
    setFiles((prev) => [...prev, ...incoming.filter((f) => !prev.some((p) => p.name === f.name && p.size === f.size))].slice(0, MAX_FILES));
    setErrors({});
  };
  const setFaq = (id: number, patch: Partial<FaqRow>) => setFaqs((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const clearContent = () => {
    setFiles([]);
    setFaqs([blankFaq(nextId.current++)]);
    setTitle("");
    setText("");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    // The dialog may sit inside the agent builder's form area.
    e.stopPropagation();
    const pairs = faqs.map((f) => ({ question: f.question.trim(), answer: f.answer.trim() })).filter((f) => f.question || f.answer);
    const next: typeof errors = {};
    if (!existing && newName.trim().length < 2) next.name = "Name this knowledge (at least 2 characters).";
    if (mode === "files" && !files.length) next.content = "Choose at least one file.";
    if (mode === "faq" && (!pairs.length || pairs.some((f) => !f.question || !f.answer))) next.content = "Every FAQ needs a question and an answer.";
    if (mode === "text" && (!title.trim() || !text.trim())) next.content = "Enter a title and the text.";
    setErrors(next);
    if (Object.keys(next).length) return;
    try {
      const r = await upload.mutateAsync({
        source: existing,
        newSource: { name: newName.trim(), departmentId: department?.id ?? null },
        kind,
        files: mode === "files" ? files : [],
        note: mode === "text" ? { title: title.trim(), text: text.trim() } : null,
        faqs: mode === "faq" ? pairs : [],
      });
      setResult(r);
      setTarget(r.source.id);
      if (r.added) onAdded?.(r, { faqs: mode === "faq", documents: mode !== "faq", policies: mode !== "faq" && kind === "policy" });
      // Keep the files that failed so they can be fixed or replaced.
      if (r.failed.length) setFiles((f) => f.filter((x) => r.failed.some((y) => y.name === x.name)));
      else {
        clearContent();
        onOpenChange(false);
        setResult(null);
      }
    } catch {
      // The mutation already showed why; keep what was entered.
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !upload.isPending && onOpenChange(o)}>
      <DialogContent size="lg" className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add knowledge</DialogTitle>
          <DialogDescription>
            {department ? `Agents in ${department.name} can answer from what you add here.` : "Every agent in the organization can use what you add here."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void submit(e)} noValidate className="grid gap-5">
          <div className="grid gap-4 sm:grid-cols-2">
            {writable.length > 0 && (
              <FormField label="Add to" htmlFor="knowledge-target">
                <Select value={chosen} onValueChange={setTarget}>
                  <SelectTrigger id="knowledge-target" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {writable.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                    <SelectItem value={NEW}>New knowledge base…</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
            )}
            {!existing && (
              <FormField label="Knowledge base name" htmlFor="knowledge-name" error={errors.name}>
                <Input id="knowledge-name" value={newName} onChange={(e) => setName(e.target.value)} maxLength={80} />
              </FormField>
            )}
          </div>

          <ChoiceGroup label="How do you want to add it?" options={MODES} value={mode} onChange={(m) => { setMode(m); setErrors({}); }} className="sm:grid-cols-3 lg:grid-cols-3" />

          {mode !== "faq" && (
            <FormField label="What is it?" htmlFor="knowledge-kind">
              <Select value={kind} onValueChange={(v) => setKind(v as KnowledgeKind)}>
                <SelectTrigger id="knowledge-kind" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {KNOWLEDGE_KINDS.map((k) => (
                    <SelectItem key={k.value} value={k.value}>
                      {k.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          )}

          {mode === "files" && (
            <div
              className={cn("grid gap-3 rounded-2xl border border-dashed p-5 text-center", dragging ? "border-primary bg-primary/5" : "border-border")}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                addFiles(e.dataTransfer.files);
              }}
            >
              <UploadCloud className="mx-auto size-6 text-muted-foreground" aria-hidden />
              <p className="text-sm">Drop files here, or</p>
              <Button type="button" variant="outline" size="sm" className="mx-auto" onClick={() => fileInput.current?.click()}>
                Choose files
              </Button>
              <input
                ref={fileInput}
                type="file"
                multiple
                accept={ACCEPT}
                aria-label="Knowledge files"
                className="sr-only"
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              {files.length > 0 && (
                <ul className="grid gap-1.5 text-left">
                  {files.map((f) => (
                    <li key={`${f.name}-${f.size}`} className="flex items-center gap-2 rounded-lg bg-muted/50 px-3 py-1.5 text-sm">
                      <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{f.name}</span>
                      <span className="text-xs tabular-nums text-muted-foreground">{Math.max(1, Math.round(f.size / 1024)).toLocaleString()} KB</span>
                      <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${f.name}`} onClick={() => setFiles((x) => x.filter((y) => y !== f))}>
                        <Trash2 />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {mode === "faq" && (
            <div className="grid gap-3">
              {faqs.map((f, i) => (
                <div key={f.id} className="grid gap-2 rounded-xl border border-border p-3">
                  <div className="flex items-start gap-2">
                    <Input className="flex-1" value={f.question} onChange={(e) => setFaq(f.id, { question: e.target.value })} maxLength={240} placeholder="Do you offer annual billing?" aria-label={`Question ${i + 1}`} />
                    {faqs.length > 1 && (
                      <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove question ${i + 1}`} onClick={() => setFaqs((rows) => rows.filter((r) => r.id !== f.id))}>
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                  <Textarea value={f.answer} onChange={(e) => setFaq(f.id, { answer: e.target.value })} rows={2} maxLength={5000} placeholder="Yes. Annual plans are billed once a year…" aria-label={`Answer ${i + 1}`} />
                </div>
              ))}
              <Button type="button" variant="ghost" size="sm" className="w-fit" leftIcon={<Plus />} onClick={() => setFaqs((rows) => [...rows, blankFaq(nextId.current++)])}>
                Add another
              </Button>
            </div>
          )}

          {mode === "text" && (
            <div className="grid gap-3">
              <FormField label="Title" htmlFor="knowledge-title">
                <Input id="knowledge-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={240} placeholder="Product catalog" />
              </FormField>
              <FormField label="Text" htmlFor="knowledge-text">
                <Textarea id="knowledge-text" value={text} onChange={(e) => setText(e.target.value)} rows={7} />
              </FormField>
            </div>
          )}

          {errors.content && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {errors.content}
            </p>
          )}
          {result && result.failed.length > 0 && (
            <Alert variant="warning" title={`${result.added} added, ${result.failed.length} not added`}>
              <ul className="grid gap-0.5">
                {result.failed.map((f) => (
                  <li key={f.name}>
                    {f.name}: {f.reason}
                  </li>
                ))}
              </ul>
            </Alert>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={upload.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={upload.isPending}>
              Add knowledge
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
