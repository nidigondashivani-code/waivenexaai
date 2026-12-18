import { FormDrawer, type FieldConfig } from "@/shared";
import { useWorkspaceMutations } from "@/features/organization/workspaces/services/api";
import { workspaceSchema, type WorkspaceInput } from "@/features/organization/workspaces/models/schemas";
import type { Workspace } from "@/features/organization/workspaces/models/types";

const BASE: FieldConfig<WorkspaceInput>[] = [
  { name: "name", label: "Name", type: "text", required: true, placeholder: "Customer Support", wide: true },
  { name: "slug", label: "Slug", type: "text", placeholder: "Generated from the name", description: "Lowercase letters, digits and hyphens. Unique in the organization.", wide: true },
  { name: "description", label: "Description", type: "textarea", rows: 3, placeholder: "What this workspace is for", wide: true },
];

const CREATE: FieldConfig<WorkspaceInput>[] = [
  ...BASE,
  { name: "color", label: "Colour", type: "color" },
  { name: "icon", label: "Icon", type: "text", placeholder: "🚀", description: "An emoji or short label." },
  { name: "memberIds", label: "Members", type: "members", wide: true, description: "You are added as the workspace admin automatically." },
];

/** Create (workspace = null) or edit a workspace. */
export function WorkspaceFormDrawer({ open, onOpenChange, workspace }: { open: boolean; onOpenChange: (o: boolean) => void; workspace: Workspace | null }) {
  const { create, update } = useWorkspaceMutations();
  const editing = !!workspace;
  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? `Edit ${workspace.name}` : "New workspace"}
      description={editing ? "Rename the workspace or change its slug and description." : "Workspaces separate teams, data and settings inside your organization."}
      schema={workspaceSchema}
      columns={2}
      resetKey={workspace?.id ?? `new-${open}`}
      defaultValues={{
        name: workspace?.name ?? "",
        slug: workspace?.slug ?? "",
        description: workspace?.description ?? "",
        color: workspace?.color ?? "#2563EB",
        icon: workspace?.icon ?? "",
        memberIds: [],
      }}
      fields={editing ? BASE : CREATE}
      submitLabel={editing ? "Save changes" : "Create workspace"}
      onSubmit={async (values) => {
        if (editing) {
          await update.mutateAsync({ id: workspace.id, body: { name: values.name, slug: values.slug, description: values.description } });
        } else {
          await create.mutateAsync(values);
        }
        onOpenChange(false);
      }}
    />
  );
}
