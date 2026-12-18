import { FormDrawer, type FieldConfig } from "@/shared";
import { useDepartmentMutations } from "@/features/organization/departments/services/api";
import { departmentSchema, type DepartmentInput } from "@/features/organization/departments/models/schemas";
import type { Department } from "@/features/organization/departments/models/types";

const FIELDS: FieldConfig<DepartmentInput>[] = [
  { name: "name", label: "Name", type: "text", required: true, placeholder: "Customer Success", wide: true },
  { name: "description", label: "Description", type: "textarea", placeholder: "What this department is responsible for", wide: true, rows: 3 },
  { name: "headUserId", label: "Department head", type: "member", description: "Added to the department automatically.", wide: true },
];

const CREATE_FIELDS: FieldConfig<DepartmentInput>[] = [...FIELDS, { name: "memberIds", label: "Members", type: "members", wide: true }];

/** Create (department = null) or edit a department in a drawer. */
export function DepartmentFormDrawer({ open, onOpenChange, department }: { open: boolean; onOpenChange: (o: boolean) => void; department: Department | null }) {
  const { create, update } = useDepartmentMutations();
  const editing = !!department;

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? `Edit ${department.name}` : "New department"}
      description={editing ? "Change the name, description or head." : "Group people by function. You can add teams to it later."}
      schema={departmentSchema}
      resetKey={department?.id ?? "new"}
      defaultValues={{
        name: department?.name ?? "",
        description: department?.description ?? "",
        headUserId: department?.head?.id ?? null,
        memberIds: [],
      }}
      fields={editing ? FIELDS : CREATE_FIELDS}
      submitLabel={editing ? "Save changes" : "Create department"}
      onSubmit={async (values) => {
        if (editing) {
          const { memberIds: _m, ...body } = values;
          await update.mutateAsync({ id: department.id, body });
        } else {
          await create.mutateAsync(values);
        }
        onOpenChange(false);
      }}
    />
  );
}
