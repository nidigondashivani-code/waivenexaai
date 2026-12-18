import { branding } from "@/config/branding";
import * as React from "react";
import { Alert } from "@wavenexa/ui";
import { FormDialog, FormDrawer, useCan, useOrg, type FieldConfig } from "@/shared";
import { useUserFilterOptions, useUserMutations } from "@/features/organization/users/services/api";
import { grantableRoles, roleOptions } from "@/features/organization/users/models/constants/roles";
import { createUserSchema, editUserSchema, inviteSchema, type CreateUserInput, type EditUserInput, type InviteInput } from "@/features/organization/users/models/schemas";
import type { Member } from "@/features/organization/users/models/types";

/** Department / team / custom-role fields shared by the invite and create forms. */
function usePlacementFields<V extends InviteInput | CreateUserInput>(): FieldConfig<V>[] {
  const { departments, teams, customRoles } = useUserFilterOptions();
  const canAssignRoles = useCan("member:update-role");
  return [
    { name: "jobTitle" as FieldConfig<V>["name"], label: "Job title", type: "text", placeholder: "Support Lead" },
    { name: "departmentId" as FieldConfig<V>["name"], label: "Department", type: "combobox", options: departments, placeholder: "No department" },
    { name: "teamIds" as FieldConfig<V>["name"], label: "Teams", type: "multiselect", options: teams, placeholder: "Add to teams", wide: true },
    ...(canAssignRoles && customRoles.length
      ? [{ name: "customRoleIds" as FieldConfig<V>["name"], label: "Custom roles", type: "multiselect" as const, options: customRoles, placeholder: "Assign custom roles", wide: true, description: "Granted on top of the base role." }]
      : []),
  ];
}

/** Invite by email (`?action=invite`). */
export function InviteUserDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { role } = useOrg();
  const { invite } = useUserMutations();
  const placement = usePlacementFields<InviteInput>();
  const fields: FieldConfig<InviteInput>[] = [
    { name: "email", label: "Email", type: "email", required: true, placeholder: "colleague@company.com", wide: true, autoComplete: "off" },
    { name: "firstName", label: "First name", type: "text", placeholder: "Optional" },
    { name: "lastName", label: "Last name", type: "text", placeholder: "Optional" },
    { name: "role", label: "Role", type: "select", required: true, options: roleOptions(grantableRoles(role)), wide: true },
    ...placement,
    { name: "message", label: "Personal note", type: "textarea", rows: 2, placeholder: "Added to the invitation email (optional)", wide: true },
  ];
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title="Invite people"
      description="They get an email with a link that is valid for 7 days. Until they accept, they show as Invited."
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
  const placement = usePlacementFields<CreateUserInput>();
  const fields: FieldConfig<CreateUserInput>[] = [
    { name: "email", label: "Email", type: "email", required: true, placeholder: "colleague@company.com", wide: true, autoComplete: "off" },
    { name: "firstName", label: "First name", type: "text", required: true },
    { name: "lastName", label: "Last name", type: "text", required: true },
    { name: "phone", label: "Phone", type: "tel", placeholder: "+919876543210", wide: true, description: "International format." },
    { name: "role", label: "Role", type: "select", required: true, options: roleOptions(grantableRoles(role)), wide: true },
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
        <Alert variant="info" title="Existing accounts">
          If the email already has a {branding.name} account, the person is simply added to this organization and keeps their own profile and password.
        </Alert>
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
  const { update } = useUserMutations();
  const { departments } = useUserFilterOptions();
  const fields: FieldConfig<EditUserInput>[] = [
    { name: "firstName", label: "First name", type: "text", required: true },
    { name: "lastName", label: "Last name", type: "text" },
    { name: "phone", label: "Phone", type: "tel", placeholder: "+919876543210", wide: true },
    { name: "jobTitle", label: "Job title", type: "text", wide: true },
    { name: "departmentId", label: "Department", type: "combobox", options: departments, placeholder: "No department", wide: true },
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
      onSubmit={async (values) => {
        if (!member) return;
        await update.mutateAsync({ id: member.id, body: values });
        onOpenChange(false);
      }}
    />
  );
}

function splitDisplayName(name: string) {
  const [first = "", ...rest] = name.trim().split(/\s+/);
  return { first, last: rest.join(" ") };
}
