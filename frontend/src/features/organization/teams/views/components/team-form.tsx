import * as React from "react";
import { FormDrawer, type FieldConfig } from "@/shared";
import { useDepartmentOptions, useTeamMutations } from "@/features/organization/teams/services/api";
import { teamSchema, type TeamInput } from "@/features/organization/teams/models/schemas";
import type { Team } from "@/features/organization/teams/models/types";

/** Create (team = null) or edit a team in a drawer. */
export function TeamFormDrawer({ open, onOpenChange, team }: { open: boolean; onOpenChange: (o: boolean) => void; team: Team | null }) {
  const { create, update } = useTeamMutations();
  const departments = useDepartmentOptions();
  const editing = !!team;

  const fields = React.useMemo(() => {
    const base: FieldConfig<TeamInput>[] = [
      { name: "name", label: "Name", type: "text", required: true, placeholder: "Platform", wide: true },
      { name: "description", label: "Description", type: "textarea", placeholder: "What this team works on", wide: true, rows: 3 },
      {
        name: "departmentId",
        label: "Department",
        type: "combobox",
        placeholder: departments.isLoading ? "Loading departments…" : "No department",
        options: departments.data ?? [],
        wide: true,
      },
      { name: "managerUserId", label: "Team manager", type: "member", description: "Added to the team automatically.", wide: true },
    ];
    return editing ? base : [...base, { name: "memberIds", label: "Members", type: "members", wide: true } satisfies FieldConfig<TeamInput>];
  }, [departments.data, departments.isLoading, editing]);

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? `Edit ${team.name}` : "New team"}
      description={editing ? "Change the name, description, department or manager." : "Bring people together around a goal. You can add members later too."}
      schema={teamSchema}
      resetKey={team?.id ?? "new"}
      defaultValues={{
        name: team?.name ?? "",
        description: team?.description ?? "",
        departmentId: team?.department?.id ?? null,
        managerUserId: team?.manager?.id ?? null,
        memberIds: [],
      }}
      fields={fields}
      submitLabel={editing ? "Save changes" : "Create team"}
      onSubmit={async (values) => {
        if (editing) {
          const { memberIds: _m, ...body } = values;
          await update.mutateAsync({ id: team.id, body: { ...body, departmentId: body.departmentId ?? null, managerUserId: body.managerUserId ?? null } });
        } else {
          await create.mutateAsync(values);
        }
        onOpenChange(false);
      }}
    />
  );
}
