import { useRouter } from "@/shared/controllers/router";
import { Button } from "@wavenexa/ui";
import { AlertTriangle, Trash2 } from "lucide-react";
import { useAuth } from "@/controllers/providers/auth-provider";
import { SectionCard, useCan, useConfirm, useOrg } from "@/shared";
import { useOrganizationMutations } from "@/features/organization/services/api";

/** Owner-only: permanently delete the organization (type the slug to confirm). */
export function DangerZone() {
  const { organization, role } = useOrg();
  const canDelete = useCan("org:delete");
  const { deleteOrganization } = useOrganizationMutations();
  const { reload, routeAfterAuth } = useAuth();
  const router = useRouter();
  const confirm = useConfirm();

  if (role !== "OWNER" || !canDelete) return null;

  return (
    <SectionCard
      className="border-destructive/30"
      title={
        <span className="flex items-center gap-2 text-destructive">
          <AlertTriangle className="size-4" aria-hidden />
          Danger zone
        </span>
      }
      description="Irreversible actions. Only organization owners see this."
    >
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">Delete this organization</p>
          <p className="text-sm text-muted-foreground">Removes {organization.name}, its members, workspaces, settings and data for everyone. This cannot be undone.</p>
        </div>
        <Button
          variant="destructive"
          leftIcon={<Trash2 />}
          onClick={() =>
            confirm({
              title: `Delete ${organization.name}?`,
              description: "Every member loses access immediately and all organization data is permanently deleted.",
              typeToConfirm: organization.slug,
              confirmLabel: "Delete organization",
              destructive: true,
              onConfirm: async () => {
                await deleteOrganization.mutateAsync(organization.slug);
                const me = await reload();
                router.replace(routeAfterAuth(me));
              },
            })
          }
        >
          Delete organization
        </Button>
      </div>
    </SectionCard>
  );
}
