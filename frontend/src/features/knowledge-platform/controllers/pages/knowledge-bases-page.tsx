import { useState } from "react";
import { Button } from "@wavenexa/ui";
import { useOrg } from "@/shared/services/hooks/use-organization";
import { useConfirm } from "@/shared/views/components/confirm-dialog";
import { useUserFilterOptions, useUsers } from "@/features/organization/users/services/api";
import { DataTable, Pager, QueryState, SelectField, TextField, listValue, panel, textValue, useKnowledgeData, useKnowledgeWrite } from "@/features/knowledge-platform/views/components/ui";
import type { Base, Collection, PageResult } from "@/features/knowledge-platform/models/types";

const visibilityOptions = [
  { id: "ORGANIZATION", name: "Organization-wide" }, { id: "PUBLIC", name: "Public within organization" },
  { id: "PRIVATE", name: "Private" }, { id: "DEPARTMENT", name: "Department" }, { id: "TEAM", name: "Team" },
];

export function Catalog({ resource }: { resource: "bases" | "collections" }) {
  const { permissions } = useOrg();
  const canEdit = permissions.has("knowledge:manage");
  const confirm = useConfirm();
  const isBase = resource === "bases";
  const [after, setAfter] = useState("");
  const [editing, setEditing] = useState<Base | Collection | "new" | null>(null);
  const row = editing && editing !== "new" ? editing : undefined;
  const base = row && "language" in row ? row : undefined;
  const collection = row && "baseId" in row ? row : undefined;
  const records = useKnowledgeData<PageResult<Base | Collection>>(`${resource}?after=${after}`.replace(/\?after=$/, ""));
  const bases = useKnowledgeData<PageResult<Base>>("bases", !isBase);
  const directory = useUserFilterOptions();
  const members = useUsers({ page: 1, pageSize: 100 });
  const write = useKnowledgeWrite();
  const columns = records.data?.items.map((item) => [
    <strong key="name">{item.name}</strong>, visibilityOptions.find((option) => option.id === item.visibility)?.name,
    "language" in item ? (item.archivedAt ? "Archived" : item.language) : (bases.data?.items.find((entry) => entry.id === item.baseId)?.name ?? item.baseId),
    canEdit && <div key="actions" className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" onClick={() => setEditing(item)}>Edit</Button>
      {isBase && "archivedAt" in item && <Button size="sm" variant="outline" onClick={() =>
        write.mutate({ path: `bases/${item.id}`, method: "PATCH", data: { archived: !item.archivedAt } })}>{item.archivedAt ? "Restore" : "Archive"}</Button>}
      <Button size="sm" variant="outline" onClick={() => confirm({
        title: `Delete ${item.name}?`, description: "This permanently deletes the contained documents and their versions.",
        confirmLabel: "Delete", onConfirm: async () => { await write.mutateAsync({ path: `${resource}/${item.id}`, method: "DELETE" }); },
      })}>Delete</Button>
    </div>,
  ]);
  return <div className="space-y-4">
    {canEdit && !editing && <Button onClick={() => setEditing("new")}>{isBase ? "New knowledge base" : "New collection"}</Button>}
    {editing && <form key={row?.id ?? "new"} className={`${panel} grid gap-4 sm:grid-cols-2`} onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const data = { name: textValue(form, "name"), visibility: textValue(form, "visibility"),
        departmentId: textValue(form, "departmentId"),
        ...(isBase ? { description: textValue(form, "description"), language: textValue(form, "language") || "und",
          tags: listValue(form, "tags"), ...(textValue(form, "ownerId") ? { ownerId: textValue(form, "ownerId") } : {}) }
          : { baseId: collection?.baseId ?? textValue(form, "baseId"), teamId: textValue(form, "teamId") }),
      };
      write.mutate({ path: row ? `${resource}/${row.id}` : resource, method: row ? "PATCH" : "POST", data },
        { onSuccess: () => setEditing(null) });
    }}>
      <TextField label="Name" name="name" value={row?.name} required />
      <SelectField label="Visibility" name="visibility" value={row?.visibility} options={visibilityOptions.filter((option) => !isBase || option.id !== "TEAM")} required />
      {!isBase && !row && <SelectField label="Knowledge base" name="baseId" options={bases.data?.items.filter((item) => !item.archivedAt) ?? []} required />}
      <SelectField label="Department" name="departmentId" value={row?.departmentId ?? ""}
        options={includeCurrent(directory.departments.map(({ value, label }) => ({ id: value, name: label })), row?.departmentId)} />
      {isBase ? <>
        <SelectField label="Owner" name="ownerId" value={base?.ownerId ?? ""}
          options={includeCurrent(members.data?.items.filter(({ status }) => status === "ACTIVE") ?? [], base?.ownerId, "Current user")} />
        <TextField label="Language code" name="language" value={base?.language ?? "und"} />
        <TextField label="Tags (comma separated)" name="tags" value={base?.tags.join(", ")} />
        <TextField label="Description" name="description" value={base?.description} />
      </> : <SelectField label="Team" name="teamId" value={collection?.teamId ?? ""}
        options={includeCurrent(directory.teams.map(({ value, label }) => ({ id: value, name: label })), collection?.teamId)} />}
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" disabled={write.isPending}>{write.isPending ? "Saving…" : "Save"}</Button>
        <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
      </div>
    </form>}
    <QueryState pending={records.isPending} error={records.error} />
    {columns && <DataTable headers={["Name", "Visibility", isBase ? "Language or status" : "Knowledge base", "Actions"]} rows={columns} />}
    <Pager after={after} next={records.data?.next} setAfter={setAfter} />
  </div>;
}

function includeCurrent(options: { id: string; name: string }[], current?: string | null, defaultLabel?: string) {
  return [
    ...(defaultLabel ? [{ id: "", name: defaultLabel }] : []),
    ...(current && !options.some(({ id }) => id === current) ? [{ id: current, name: current }] : []),
    ...options,
  ];
}
