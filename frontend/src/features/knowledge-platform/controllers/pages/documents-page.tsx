import { useState } from "react";
import { Button } from "@wavenexa/ui";
import { useConfirm } from "@/shared/views/components/confirm-dialog";
import { useOrg } from "@/shared/services/hooks/use-organization";
import { DataTable, Destination, Field, Pager, QueryState, SelectField, TextField, fieldStyle, listValue, panel, showDate, textValue, useKnowledgeData, useKnowledgeWrite } from "@/features/knowledge-platform/views/components/ui";
import type { Document, DocumentDetails, PageResult } from "@/features/knowledge-platform/models/types";

type View = "documents" | "faq" | "chunking" | "versioning";
const supported = ".pdf,.docx,.txt,.csv,.md,.markdown,.html,.htm,.png,.jpg,.jpeg,.webp,.tiff,.bmp,.vtt,.srt";

function DocumentForm({ document, faq, onClose }: { document?: Document; faq: boolean; onClose: () => void }) {
  const write = useKnowledgeWrite();
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [metadataError, setMetadataError] = useState("");
  return <form className={`${panel} grid gap-4 sm:grid-cols-2`} onSubmit={(event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const path = document ? `documents/${document.id}` : "documents";
    const method = document ? "PATCH" : "POST";
    if (file) {
      const upload = new FormData();
      for (const key of ["title", "baseId", "collectionId", "kind", "tags", "language"]) {
        const value = textValue(form, key);
        if (value || key === "tags" || key === "collectionId") upload.set(key, value);
      }
      if (document) upload.set("documentId", document.id);
      upload.set("file", file);
      write.mutate({ path: "upload", method: "POST", data: upload }, { onSuccess: onClose });
      return;
    }
    const content = textValue(form, "text");
    const rawMetadata = textValue(form, "metadata");
    let metadata: Record<string, unknown> | undefined;
    if (rawMetadata) {
      try {
        const parsed: unknown = JSON.parse(rawMetadata);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
        metadata = parsed as Record<string, unknown>;
      } catch {
        setMetadataError("Enter metadata as a JSON object.");
        return;
      }
    }
    setMetadataError("");
    const data = {
      baseId: textValue(form, "baseId"), collectionId: textValue(form, "collectionId"), tags: listValue(form, "tags"),
      ...(metadata ? { metadata } : {}),
      ...(form.has("sourceUrl") ? { sourceUrl: textValue(form, "sourceUrl") } : {}),
      ...(faq ? { kind: "faq", question: textValue(form, "question"), answer: textValue(form, "answer"), category: textValue(form, "category") || "General" }
        : { title: textValue(form, "title"), ...(form.has("kind") ? { kind: textValue(form, "kind") } : {}),
          ...(content ? { text: content } : {}), ...(textValue(form, "language") ? { language: textValue(form, "language") } : {}) }),
    };
    write.mutate({ path, method, data }, { onSuccess: onClose });
  }}>
    <Destination baseId={document?.baseId} collectionId={document?.collectionId} locked={!!document} />
    {faq ? <>
      <TextField label="Question" name="question" value={document?.faq?.question} required />
      <TextField label="Category" name="category" value={document?.faq?.category} />
      <div className="sm:col-span-2"><Field label="Answer"><textarea name="answer" className={fieldStyle} rows={5} required defaultValue={document?.faq?.answer} /></Field></div>
    </> : <>
      <TextField label="Title" name="title" value={document?.title} required={!file} />
      {document ? <TextField label="Language code" name="language" value={document.language} /> :
        <SelectField label="Document type" name="kind" required options={[
          { id: "document", name: "Document" }, { id: "audio-transcript", name: "Audio transcript" }, { id: "video-transcript", name: "Video transcript" },
        ]} />}
      <div className={`rounded-xl border border-dashed p-5 text-center text-sm sm:col-span-2 ${dragging ? "border-primary bg-primary/5" : "border-border"}`}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); setFile(event.dataTransfer.files[0] ?? null); }}>
        <label className="grid gap-3">
          <span>{file ? file.name : "Drop a document here or choose a file"}</span>
          <input type="file" accept={supported} onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="mx-auto max-w-full" />
        </label>
        {file && <Button type="button" variant="ghost" size="sm" onClick={() => setFile(null)}>Clear selection</Button>}
      </div>
      {!file && <div className="sm:col-span-2"><Field label={document ? "Replacement text (optional)" : "Document text"}>
        <textarea name="text" rows={6} className={fieldStyle} required={!document} />
      </Field></div>}
    </>}
    <TextField label="Tags (comma separated)" name="tags" value={document?.tags.join(", ")} />
    {!faq && !file && <TextField label="Source URL" name="sourceUrl" value={document?.sourceUrl ?? ""} type="url" />}
    {!file && <details className="sm:col-span-2">
      <summary className="cursor-pointer text-sm font-medium">Edit metadata</summary>
      <div className="mt-2"><Field label="Metadata (JSON object)">
        <textarea name="metadata" className={fieldStyle} rows={3}
          defaultValue={document ? JSON.stringify(document.metadata, null, 2) : ""} />
      </Field></div>
    </details>}
    {metadataError && <p role="alert" className="text-sm text-destructive sm:col-span-2">{metadataError}</p>}
    <div className="flex gap-2 sm:col-span-2"><Button type="submit" disabled={write.isPending}>{write.isPending ? "Processing…" : "Save"}</Button>
      <Button type="button" variant="outline" onClick={onClose}>Cancel</Button></div>
    {write.isPending && <progress aria-label="Processing document" className="w-full sm:col-span-2" />}
  </form>;
}

function DocumentPreview({ documentId, view, canEdit }: { documentId: string; view: View; canEdit: boolean }) {
  const [revision, setRevision] = useState<number>();
  const [after, setAfter] = useState<number>();
  const params = new URLSearchParams();
  if (revision !== undefined) params.set("revision", String(revision));
  if (after !== undefined) params.set("afterChunk", String(after));
  const details = useKnowledgeData<DocumentDetails>(`documents/${documentId}?${params}`, true, true);
  const audit = useKnowledgeData<{ id: string; action: string; actorId: string; createdAt: string }[]>(`documents/${documentId}/audit`, view === "versioning");
  const write = useKnowledgeWrite();
  const confirm = useConfirm();
  if (!details.data) return <QueryState pending={details.isPending} error={details.error} />;
  const { document, version, versions, nextChunk } = details.data;
  const requeuePath = (action: string) => `documents/${documentId}/revisions/${version.revision}/${action}`;
  return <section className={`${panel} space-y-4`}>
    <h2 className="text-lg font-semibold">{document.title}</h2>
    <div className="flex flex-wrap items-end gap-3">
      <SelectField key={version.revision} label="Revision" name="revision" value={String(version.revision)}
        required options={versions.map((item) => ({ id: String(item.revision), name: `Revision ${item.revision} · ${item.status}` }))}
        onChange={(value) => { setRevision(Number(value)); setAfter(undefined); }} />
      {canEdit && ["INDEXED", "FAILED"].includes(version.status) && <Button variant="outline" disabled={write.isPending}
        onClick={() => write.mutate({ path: requeuePath("retry"), method: "POST" })}>Reindex revision</Button>}
      {canEdit && version.status === "INDEXED" && version.revision !== document.currentRevision &&
        <Button variant="outline" onClick={() => confirm({ title: `Restore revision ${version.revision}?`,
          description: "The restored content is queued as a new revision.", confirmLabel: "Restore",
          onConfirm: async () => { await write.mutateAsync({ path: requeuePath("rollback"), method: "POST" }); setRevision(undefined); },
        })}>Rollback</Button>}
    </div>
    {version.error && <p role="alert" className="text-sm text-destructive">{version.error}</p>}
    {view === "chunking" ? <>
      <DataTable headers={["Chunk", "Offsets", "Text"]} rows={version.chunks.map((chunk) =>
        [chunk.ordinal + 1, `${chunk.startOffset}–${chunk.endOffset}`, <p key="text" className="max-w-2xl whitespace-pre-wrap">{chunk.text}</p>])} />
      {after !== undefined && <Button size="sm" variant="outline" onClick={() => setAfter(undefined)}>First chunks</Button>}
      {nextChunk !== null && <Button size="sm" variant="outline" onClick={() => setAfter(nextChunk)}>Next chunks</Button>}
    </> : <>
      <p className="text-sm text-muted-foreground">{document.language} · {version.bytes.toLocaleString()} bytes · {version.status}
        {document.tags.length ? ` · ${document.tags.join(", ")}` : ""}</p>
      {document.sourceUrl && <a className="break-all text-primary underline" href={document.sourceUrl} target="_blank" rel="noreferrer">{document.sourceUrl}</a>}
      <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-4 text-sm">{version.text}</pre>
      {Object.keys(document.metadata).length > 0 && <details><summary>Metadata</summary>
        <pre className="overflow-auto text-xs">{JSON.stringify(document.metadata, null, 2)}</pre></details>}
    </>}
    {view === "versioning" && <>
      <h3 className="font-semibold">Audit history</h3>
      <QueryState pending={audit.isPending} error={audit.error} />
      {audit.data && <DataTable headers={["Action", "Actor", "Date"]} rows={audit.data.map((event) =>
        [event.action, event.actorId ?? "System", showDate(event.createdAt)])} />}
    </>}
  </section>;
}

export function DocumentsPage({ view = "documents" }: { view?: View }) {
  const { permissions } = useOrg();
  const canEdit = permissions.has("knowledge:manage");
  const faq = view === "faq";
  const editable = view === "documents" || faq;
  const [after, setAfter] = useState("");
  const [edit, setEdit] = useState<Document | "new" | null>(null);
  const [preview, setPreview] = useState<string>();
  const params = new URLSearchParams();
  if (faq) params.set("kind", "faq");
  if (after) params.set("after", after);
  const records = useKnowledgeData<PageResult<Document>>(`documents?${params}`, true, true);
  const write = useKnowledgeWrite();
  const confirm = useConfirm();
  return <div className="space-y-4">
    {editable && canEdit && !edit && <Button onClick={() => setEdit("new")}>{faq ? "New FAQ" : "Upload document"}</Button>}
    {edit && <DocumentForm key={edit === "new" ? "new" : edit.id} faq={faq || (edit !== "new" && edit.kind === "faq")}
      document={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} />}
    <QueryState pending={records.isPending} error={records.error} />
    {records.data && <DataTable headers={[faq ? "Question" : "Document", faq ? "Category" : "Type", "Revision", "Status", "Actions"]}
      rows={records.data.items.map((document) => [
        <button key="title" className="text-left font-semibold text-primary hover:underline" onClick={() => setPreview(document.id)}>{document.title}</button>,
        document.faq?.category ?? document.kind, document.currentRevision, document.versions[0]?.status ?? "QUEUED",
        <div key="actions" className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setPreview(document.id)}>{view === "chunking" ? "Chunks" : "View"}</Button>
          {editable && canEdit && <>
            <Button size="sm" variant="outline" onClick={() => setEdit(document)}>{document.kind === "faq" ? "Edit" : "Edit or replace"}</Button>
            <Button size="sm" variant="outline" onClick={() => confirm({ title: `Delete ${document.title}?`,
              description: "This permanently removes every revision and indexed chunk.", confirmLabel: "Delete",
              onConfirm: async () => { await write.mutateAsync({ path: `documents/${document.id}`, method: "DELETE" }); if (preview === document.id) setPreview(undefined); },
            })}>Delete</Button>
          </>}
        </div>,
      ])} />}
    <Pager next={records.data?.next} after={after} setAfter={setAfter} />
    {preview && <div className="space-y-2">
      <Button size="sm" variant="outline" onClick={() => setPreview(undefined)}>Close preview</Button>
      <DocumentPreview key={preview} documentId={preview} view={view} canEdit={canEdit} />
    </div>}
  </div>;
}
