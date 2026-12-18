import { FormBuilder, KeyValue, PageSkeleton, ErrorState, SectionCard, formatDate, useCan, type FieldConfig } from "@/shared";
import { useAuth } from "@/controllers/providers/auth-provider";
import { useOrganizationMutations, useOrganizationProfile } from "@/features/organization/services/api";
import { profileSchema, type ProfileInput } from "@/features/organization/models/schemas";
import { SIZE_LABELS, type OrganizationSize } from "@/features/organization/models/types";

const SIZE_OPTIONS = (Object.keys(SIZE_LABELS) as OrganizationSize[]).map((v) => ({ value: v, label: SIZE_LABELS[v] }));

export function ProfileTab() {
  const { data, isLoading, error, refetch } = useOrganizationProfile();
  const { updateProfile } = useOrganizationMutations();
  const { reload } = useAuth();
  const canEdit = useCan("org:update");

  if (isLoading) return <PageSkeleton cards={1} />;
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />;

  const disabled = !canEdit;
  const fields: FieldConfig<ProfileInput>[] = [
    { name: "name", label: "Organization name", type: "text", required: true, disabled },
    { name: "slug", label: "Slug", type: "text", required: true, disabled, description: "Used in links. Changing it breaks old links." },
    { name: "legalName", label: "Legal name", type: "text", placeholder: "Acme Corporation Pvt Ltd", disabled },
    { name: "industry", label: "Industry", type: "text", placeholder: "Software", disabled },
    { name: "size", label: "Company size", type: "select", options: SIZE_OPTIONS, placeholder: "Choose a size", disabled },
    { name: "website", label: "Website", type: "url", placeholder: "https://acme.com", disabled },
    { name: "description", label: "About", type: "textarea", rows: 4, placeholder: "What your organization does", disabled, wide: true },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
      <SectionCard title="Company profile" description="How your organization appears across the platform, in emails and on invitations.">
        <FormBuilder
          id="org-profile"
          schema={profileSchema}
          columns={2}
          resetKey={data.updatedAt}
          defaultValues={{
            name: data.name,
            slug: data.slug,
            legalName: data.legalName ?? "",
            industry: data.industry ?? "",
            size: data.size,
            website: data.website ?? "",
            description: data.description ?? "",
          }}
          fields={fields}
          hideFooter={!canEdit}
          submitLabel="Save profile"
          onSubmit={async (values) => {
            await updateProfile.mutateAsync(values);
            // The organization name also appears in the sidebar and switcher.
            await reload();
          }}
        />
      </SectionCard>
      <SectionCard title="Details" className="h-fit">
        <KeyValue
          className="sm:grid-cols-1"
          items={[
            { label: "Organization ID", value: <span className="font-mono text-xs">{data.id}</span> },
            { label: "Your role", value: data.role.charAt(0) + data.role.slice(1).toLowerCase() },
            { label: "Created", value: formatDate(data.createdAt) },
            { label: "Last updated", value: formatDate(data.updatedAt) },
          ]}
        />
      </SectionCard>
    </div>
  );
}
