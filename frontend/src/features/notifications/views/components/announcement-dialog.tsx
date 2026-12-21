import { ROLE_ORDER } from "@/features/organization/users/models/constants/roles";
import { FormDialog, ROLE_LABELS, type FieldConfig } from "@/shared";
import { useNotificationMutations } from "@/features/notifications/services/api";
import { announcementSchema, type AnnouncementInput } from "@/features/notifications/models/schemas";
import { NOTIFICATION_SEVERITIES, SEVERITY_LABELS } from "@/features/notifications/models/types";

const FIELDS: FieldConfig<AnnouncementInput>[] = [
  { name: "title", label: "Title", type: "text", required: true, placeholder: "Scheduled maintenance on Saturday" },
  { name: "body", label: "Message", type: "textarea", rows: 4, placeholder: "What people need to know", description: "Up to 1000 characters." },
  { name: "severity", label: "Severity", type: "select", options: NOTIFICATION_SEVERITIES.map((s) => ({ value: s, label: SEVERITY_LABELS[s] })) },
  { name: "link", label: "Link", type: "text", placeholder: "/dashboard/billing", description: "Optional in-app page opened when the notification is clicked." },
  {
    name: "roles",
    label: "Send to",
    type: "multiselect",
    placeholder: "Everyone in the organization",
    description: "Leave empty to notify every member.",
    options: ROLE_ORDER.map((r) => ({ value: r, label: ROLE_LABELS[r] })),
  },
];

/** Admin-only: send an in-app announcement to everyone or to selected roles. */
export function AnnouncementDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { announce } = useNotificationMutations();
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Send announcement"
      description="Members receive it in their inbox and through the channels they've enabled for system notifications."
      schema={announcementSchema}
      resetKey={open}
      defaultValues={{ title: "", body: "", severity: "INFO", link: "", roles: [] }}
      fields={FIELDS}
      submitLabel="Send announcement"
      onSubmit={async (v) => {
        await announce.mutateAsync({
          title: v.title,
          severity: v.severity,
          body: v.body ?? undefined,
          link: v.link || undefined,
          roles: v.roles?.length ? v.roles : undefined,
        });
        onOpenChange(false);
      }}
    />
  );
}
