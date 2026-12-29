import { branding } from "@/config/branding";
import * as React from "react";
import { Alert, Button } from "@wavenexa/ui";
import { FormDialog, FormDrawer, useCan, useOrg, type FieldConfig } from "@/shared";
import { useStarterDepartments, useUserFilterOptions, useUserMutations } from "@/features/organization/users/services/api";
import { INVITE_ROLES, STARTER_DEPARTMENTS, grantableRoles, roleOptions } from "@/features/organization/users/models/constants/roles";
import { createUserSchema, editUserSchema, inviteSchema, type CreateUserInput, type EditUserInput, type InviteInput } from "@/features/organization/users/models/schemas";
import type { Member } from "@/features/organization/users/models/types";

// Keep the menu inside the browser's native select when the drawer traps focus.
function DepartmentSelect({
  value, onChange, placeholder, ...attributes
}: Pick<React.ComponentProps<"select">, "id" | "aria-invalid" | "aria-describedby"> & {
  value: unknown;
  onChange: (value: string | null) => void;
  placeholder: string;
}) {
  const { departments, departmentQuery, canReadDepartments, noDepartments } = useUserFilterOptions();
  const canCreate = useCan("department:create");
  const starter = useStarterDepartments();
  const selected = typeof value === "string" ? value : "";
  const status = !canReadDepartments ? "No department access"
    : departmentQuery.isLoading ? "Loading departments?"
    : departmentQuery.isError ? "Could not load departments"
    : noDepartments ? "No departments yet" : placeholder;
  return (
    <div className="grid min-w-0 gap-2">
      <select
        {...attributes}
        className="h-10 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-sm focus:ring-2 focus:ring-ring"
        value={selected}
        onChange={(event) => onChange(event.target.value || null)}
        disabled={!departments.length || starter.isPending}
      >
        <option value="">{status}</option>
        {selected && !departments.some((d) => d.value === selected) && (
          <option value={selected}>Current department</option>
        )}
        {departments.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
      </select>
      {departmentQuery.isError && (
        <Button type="button" size="sm" variant="outline" loading={departmentQuery.isFetching} onClick={() => void departmentQuery.refetch()}>
          Retry loading departments
        </Button>
      )}
      {noDepartments && (canCreate ? (
        <Button type="button" size="sm" variant="outline" className="h-auto whitespace-normal py-2"
          loading={starter.isPending} onClick={() => starter.mutate(STARTER_DEPARTMENTS, {
            onError: () => void departmentQuery.refetch(),
          })}>
          Add {STARTER_DEPARTMENTS.slice(0, -1).join(", ")} and {STARTER_DEPARTMENTS.at(-1)}
        </Button>
      ) : <p className="text-xs">Ask an organization owner to add a department.</p>)}
    </div>
  );
}

const rolesFor = (myRole: string) => {
  const allowed = grantableRoles(myRole);
  return roleOptions(INVITE_ROLES.filter((r) => allowed.includes(r)));
};

/** Department / team / custom-role fields shared by the invite and create forms. */
function usePlacementFields<V extends InviteInput | CreateUserInput>(mode: "create" | "invite"): FieldConfig<V>[] {
  const { teams, customRoles } = useUserFilterOptions();
  const canAssignRoles = useCan("member:update-role");
  return [
    { name: "jobTitle" as FieldConfig<V>["name"], label: "Job title", type: "text", placeholder: "Sales Executive" },
    {
      name: "departmentId" as FieldConfig<V>["name"],
      label: "Department",
      type: "custom",
      render: ({ value, onChange }) => <DepartmentSelect value={value} onChange={onChange} placeholder={mode === "create" ? "Assign later (optional)" : "Choose a department"} />,
      description: mode === "create" ? "An owner can assign a department later by editing the user." : "Required for employees.",
    },
    { name: "teamIds" as FieldConfig<V>["name"], label: "Teams", type: "multiselect", options: teams, placeholder: "Add to teams (optional)", wide: true, description: "A team from another department also gives access to that department's agents and knowledge." },
    ...(canAssignRoles && customRoles.length
      ? [{ name: "customRoleIds" as FieldConfig<V>["name"], label: "Custom roles", type: "multiselect" as const, options: customRoles, placeholder: "Assign custom roles", wide: true, description: "Granted on top of the base role." }]
      : []),
  ];
}

/** Invite by email (`?action=invite`). */
export function InviteUserDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { role } = useOrg();
  const { invite } = useUserMutations();
  const placement = usePlacementFields<InviteInput>("invite");
  const fields: FieldConfig<InviteInput>[] = [
    { name: "email", label: "Email", type: "email", required: true, placeholder: "colleague@company.com", wide: true, autoComplete: "off" },
    { name: "firstName", label: "First name", type: "text", placeholder: "Optional" },
    { name: "lastName", label: "Last name", type: "text", placeholder: "Optional" },
    { name: "role", label: "Role", type: "select", required: true, options: rolesFor(role), wide: true },
    ...placement,
    { name: "message", label: "Personal note", type: "textarea", rows: 2, placeholder: "Added to the invitation email (optional)", wide: true },
  ];
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title="Invite people"
      description="They get an email with a link that is valid for 7 days. Once they accept, they can start working in their department right away."
      schema={inviteSchema}
      columns={2}
      resetKey={open}
      defaultValues={{ email: "", role: "MEMBER", firstName: "", lastName: "", jobTitle: "", departmentId: null, teamIds: [], customRoleIds: [], message: "" }}
      fields={fields}
      submitLabel="Send invitation"
      onSubmit={async (values) => {
        await invite.mutateAsync(values);
        onOpenChange(false);
      }}
    />
  );
}

/** Admin-created account (`?action=create`). */
export function CreateUserDrawer({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { role } = useOrg();
  const { create } = useUserMutations();
  const placement = usePlacementFields<CreateUserInput>("create");
  const fields: FieldConfig<CreateUserInput>[] = [
    { name: "email", label: "Email", type: "email", required: true, placeholder: "colleague@company.com", wide: true, autoComplete: "off" },
    { name: "firstName", label: "First name", type: "text", required: true },
    { name: "lastName", label: "Last name", type: "text", required: true },
    { name: "phone", label: "Phone", type: "tel", placeholder: "+919876543210", wide: true, description: "International format." },
    { name: "role", label: "Role", type: "select", required: true, options: rolesFor(role), wide: true },
    ...placement,
    {
      name: "setPassword",
      label: "Set an initial password",
      type: "switch",
      wide: true,
      description: "Otherwise new accounts get an email link to choose their own password.",
    },
    {
      name: "password",
      label: "Initial password",
      type: "password",
      wide: true,
      hidden: (v) => !v.setPassword,
      description: "10+ characters with upper and lower case, a number and a symbol. Share it securely.",
    },
  ];
  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="Create user"
      description="Adds the person as an active member right away."
      intro={
        <div className="grid gap-3">
          <Alert variant="info" title="Existing accounts">
            If the email already has a {branding.name} account, the person is simply added to this organization and keeps their own profile and password.
          </Alert>
        </div>
      }
      schema={createUserSchema}
      columns={2}
      resetKey={open}
      defaultValues={{ email: "", firstName: "", lastName: "", phone: "", role: "MEMBER", jobTitle: "", departmentId: null, teamIds: [], customRoleIds: [], setPassword: false, password: "" }}
      fields={fields}
      submitLabel="Create user"
      onSubmit={async ({ setPassword, password, ...values }) => {
        await create.mutateAsync({ ...values, ...(setPassword && password ? { password } : {}) });
        onOpenChange(false);
      }}
    />
  );
}

/** Edit profile + placement. */
export function EditUserDrawer({ member, onOpenChange }: { member: Member | null; onOpenChange: (o: boolean) => void }) {
  const { role } = useOrg();
  // A department decides what someone can access, so only the owner moves people between departments.
  const isOwner = role === "OWNER";
  const { update } = useUserMutations();
  const department: FieldConfig<EditUserInput> = {
    name: "departmentId", label: "Department", type: "custom", wide: true,
    render: ({ value, onChange }) => <DepartmentSelect value={value} onChange={onChange} placeholder="No department" />,
  };
  const fields: FieldConfig<EditUserInput>[] = [
    { name: "firstName", label: "First name", type: "text", required: true },
    { name: "lastName", label: "Last name", type: "text" },
    { name: "phone", label: "Phone", type: "tel", placeholder: "+919876543210", wide: true },
    { name: "jobTitle", label: "Job title", type: "text", wide: true },
    ...(isOwner ? [department] : []),
  ];
  const fallback = React.useMemo(() => splitDisplayName(member?.name ?? ""), [member?.name]);
  return (
    <FormDrawer
      open={!!member}
      onOpenChange={onOpenChange}
      title={member ? `Edit ${member.name}` : "Edit user"}
      description="Profile details and placement in the organization."
      schema={editUserSchema}
      columns={2}
      resetKey={member?.id ?? "none"}
      defaultValues={{
        firstName: member?.firstName ?? fallback.first,
        lastName: member?.lastName ?? fallback.last,
        phone: member?.phone ?? "",
        jobTitle: member?.jobTitle ?? "",
        departmentId: member?.department?.id ?? null,
      }}
      fields={fields}
      submitLabel="Save changes"
      onSubmit={async ({ departmentId, ...values }) => {
        if (!member) return;
        await update.mutateAsync({ id: member.id, body: isOwner ? { ...values, departmentId } : values });
        onOpenChange(false);
      }}
    />
  );
}

function splitDisplayName(name: string) {
  const [first = "", ...rest] = name.trim().split(/\s+/);
  return { first, last: rest.join(" ") };
}
