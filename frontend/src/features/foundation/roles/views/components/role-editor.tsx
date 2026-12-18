import * as React from "react";
import { cn } from "@wavenexa/ui";
import { FormDrawer, type FieldConfig } from "@/shared";
import { useRoleMutations } from "@/features/foundation/roles/services/api";
import { ROLE_COLORS, roleSchema, type RoleInput } from "@/features/foundation/roles/models/schemas";
import type { CustomRole } from "@/features/foundation/roles/models/types";
import { PermissionChecklist } from "./permission-checklist";

function ColorSwatches({ value, onChange, id }: { value: string; onChange: (v: string) => void; id: string }) {
  return (
    <div id={id} role="radiogroup" aria-label="Role colour" className="flex flex-wrap gap-2">
      {ROLE_COLORS.map((c) => {
        const active = value?.toUpperCase() === c;
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={c}
            onClick={() => onChange(c)}
            className={cn(
              "size-7 rounded-full border-2 border-surface shadow-sm ring-offset-2 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active && "ring-2 ring-primary",
            )}
            style={{ backgroundColor: c }}
          />
        );
      })}
    </div>
  );
}

const FIELDS: FieldConfig<RoleInput>[] = [
  { name: "name", label: "Name", type: "text", required: true, placeholder: "Support Lead" },
  { name: "description", label: "Description", type: "textarea", rows: 2, placeholder: "Who this role is for" },
  {
    name: "color",
    label: "Badge colour",
    type: "custom",
    render: ({ value, onChange, id }) => <ColorSwatches id={id} value={value as string} onChange={onChange} />,
  },
  {
    name: "permissions",
    label: "Permissions",
    type: "custom",
    description: "Granted on top of each member's base role.",
    render: ({ value, onChange, id }) => <PermissionChecklist id={id} value={(value as string[]) ?? []} onChange={onChange} />,
  },
];

/** Create (role = null), edit, or start from a template (`template`, e.g. a system role's permissions). */
export function RoleEditorDrawer({
  open,
  onOpenChange,
  role,
  template,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  role: CustomRole | null;
  template?: { name: string; permissions: string[] } | null;
}) {
  const { create, update } = useRoleMutations();
  const editing = !!role;

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? `Edit ${role.name}` : "New custom role"}
      description={
        editing
          ? `Key: ${role.key}. Changes apply to its ${role.memberCount} member${role.memberCount === 1 ? "" : "s"} immediately.`
          : "Bundle permissions into a role, then assign it to people on top of their base role."
      }
      schema={roleSchema}
      resetKey={role?.id ?? `new-${template?.name ?? ""}-${open}`}
      defaultValues={{
        name: role?.name ?? template?.name ?? "",
        description: role?.description ?? "",
        color: role?.color ?? ROLE_COLORS[0],
        permissions: role?.permissions ?? template?.permissions ?? [],
      }}
      fields={FIELDS}
      submitLabel={editing ? "Save role" : "Create role"}
      onSubmit={async (values) => {
        if (editing) await update.mutateAsync({ id: role.id, body: values });
        else await create.mutateAsync(values);
        onOpenChange(false);
      }}
    />
  );
}
