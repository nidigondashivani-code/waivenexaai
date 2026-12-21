import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Input, toast } from "@wavenexa/ui";
import { useState, type ReactNode } from "react";
import { useOrg } from "@/shared/services/hooks/use-organization";
import { knowledgeRequest } from "@/features/knowledge-platform/services/api";
import type { Base, Collection, PageResult } from "@/features/knowledge-platform/models/types";

export const fieldStyle = "min-w-0 max-w-full w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";
export const panel = "min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5";

/** True while the response mentions a document version that is still being indexed. */
const isIndexing = (data: unknown) => !!data && /"status":"(QUEUED|PROCESSING)"/.test(JSON.stringify(data));

/** `poll`: refresh every 4 s, but only while something in the response is still being indexed. */
export function useKnowledgeData<T>(path: string, enabled = true, poll = false) {
  const { organizationId } = useOrg();
  return useQuery({ queryKey: ["knowledge", organizationId, path], queryFn: ({ signal }) => knowledgeRequest<T>(organizationId, path, "GET", undefined, signal), enabled,
    refetchInterval: (query) => (poll && isIndexing(query.state.data) ? 4000 : false) });
}

export function useKnowledgeWrite() {
  const { organizationId } = useOrg();
  const queries = useQueryClient();
  return useMutation({
    mutationFn: ({ path, method, data }: { path: string; method: "POST" | "PATCH" | "PUT" | "DELETE"; data?: Record<string, unknown> | FormData }) =>
      knowledgeRequest(organizationId, path, method, data),
    onSuccess: () => {
      toast.success("Knowledge updated");
      void queries.invalidateQueries({ queryKey: ["knowledge", organizationId] });
    },
    onError: (error) => toast.error(error.message),
  });
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid grid-cols-1 gap-1.5 text-sm font-medium">{label}{children}</label>;
}

export function TextField({ label, name, value, required, type = "text" }: {
  label: string; name: string; value?: string | number; required?: boolean; type?: string;
}) {
  return <Field label={label}><Input name={name} defaultValue={value} required={required} type={type} /></Field>;
}

export function SelectField({ label, name, value, options, required, onChange }: {
  label: string; name: string; value?: string; options: { id: string; name: string }[]; required?: boolean; onChange?: (value: string) => void;
}) {
  return <Field label={label}><select name={name} className={fieldStyle} defaultValue={value} required={required}
    onChange={(event) => onChange?.(event.target.value)}>
    {!required && !options.some((option) => option.id === "") && <option value="">None</option>}
    {options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
  </select></Field>;
}

export function Destination({ baseId, collectionId, locked }: { baseId?: string; collectionId?: string | null; locked?: boolean }) {
  const bases = useKnowledgeData<PageResult<Base>>("bases");
  const collections = useKnowledgeData<PageResult<Collection>>("collections");
  const options = bases.data?.items.filter((base) => !base.archivedAt) ?? [];
  const [selected, setSelected] = useState(baseId ?? "");
  const current = selected || options[0]?.id;
  return (
    <>
      {locked ? <input type="hidden" name="baseId" value={current} /> :
        <SelectField label="Knowledge base" name="baseId" value={current} options={options} required onChange={setSelected} />}
      <SelectField key={current} label="Collection" name="collectionId" value={current === baseId ? collectionId ?? "" : ""}
        options={collections.data?.items.filter((item) => item.baseId === current) ?? []} />
    </>
  );
}

export function QueryState({ pending, error, empty }: { pending?: boolean; error?: Error | null; empty?: boolean }) {
  if (pending) return <p role="status" className="p-4 text-sm text-muted-foreground">Loading knowledge…</p>;
  if (error) return <p role="alert" className="p-4 text-sm text-destructive">{error.message}</p>;
  if (empty) return <p className="p-4 text-sm text-muted-foreground">No records yet.</p>;
  return null;
}

export function DataTable({ headers, rows }: { headers: string[]; rows: ReactNode[][] }) {
  return <div tabIndex={0} role="region" aria-label="Knowledge records" className="min-w-0 max-w-full overscroll-x-contain [overflow-wrap:normal] overflow-x-auto rounded-xl border border-border bg-card">
    <table className="w-full text-left text-sm">
      <thead className="border-b border-border bg-muted/50"><tr>{headers.map((header) =>
        <th key={header} scope="col" className="whitespace-nowrap px-4 py-3 font-semibold">{header}</th>)}</tr></thead>
      <tbody>{rows.map((cells, i) => <tr key={i} className="border-b border-border last:border-0">
        {cells.map((cell, j) => <td key={j} className="px-4 py-3 align-top">{cell}</td>)}
      </tr>)}</tbody>
    </table>
    {rows.length === 0 && <QueryState empty />}
  </div>;
}

export function Pager({ next, after, setAfter }: { next?: string | null; after: string; setAfter: (value: string) => void }) {
  return (after || next) && <div className="flex flex-wrap gap-2">
    <Button variant="outline" size="sm" disabled={!after} onClick={() => setAfter("")}>First page</Button>
    <Button variant="outline" size="sm" disabled={!next} onClick={() => setAfter(next!)}>Next page</Button>
  </div>;
}

export const showDate = (date: string) => new Date(date).toLocaleDateString();
export const textValue = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
export const listValue = (form: FormData, name: string) => textValue(form, name).split(",").map((item) => item.trim()).filter(Boolean);
