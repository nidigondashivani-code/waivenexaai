import { FormBuilder, ErrorState, PageSkeleton, SectionCard, useCan, type FieldConfig } from "@/shared";
import { useAuth } from "@/controllers/providers/auth-provider";
import { useLocalization, useOrganizationMutations } from "@/features/organization/services/api";
import { useReferenceOptions } from "@/features/organization/services/hooks/use-reference-options";
import { localizationSchema, type LocalizationInput } from "@/features/organization/models/schemas";

export function LocalizationTab() {
  const { data, isLoading, error, refetch } = useLocalization();
  const ref = useReferenceOptions();
  const { updateLocalization } = useOrganizationMutations();
  const { reload } = useAuth();
  const canEdit = useCan("org:update");

  if (isLoading || ref.loading) return <PageSkeleton cards={1} />;
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (ref.error) return <ErrorState error={ref.error} />;

  const disabled = !canEdit;
  const fields: FieldConfig<LocalizationInput>[] = [
    { name: "country", label: "Country", type: "combobox", options: ref.countries, placeholder: "Choose a country", disabled },
    { name: "timezone", label: "Time zone", type: "combobox", options: ref.timezones, required: true, disabled, description: "Used for business hours, reports and scheduled jobs." },
    { name: "currency", label: "Currency", type: "combobox", options: ref.currencies, required: true, disabled, description: "Default for billing, invoices and amounts." },
    { name: "languages", label: "Enabled languages", type: "multiselect", options: ref.languages, required: true, disabled, wide: true },
    { name: "defaultLanguage", label: "Default language", type: "combobox", options: ref.languages, required: true, disabled, description: "Must be one of the enabled languages." },
  ];

  return (
    <SectionCard title="Localization" description="Regional defaults for everyone in the organization. Members can override language and time zone in their own preferences.">
      <FormBuilder
        id="org-localization"
        schema={localizationSchema}
        columns={2}
        resetKey={JSON.stringify(data)}
        defaultValues={{ country: data.country, timezone: data.timezone, currency: data.currency, languages: data.languages, defaultLanguage: data.defaultLanguage }}
        fields={fields}
        hideFooter={!canEdit}
        submitLabel="Save localization"
        onSubmit={async (values) => {
          await updateLocalization.mutateAsync(values);
          await reload();
        }}
      />
    </SectionCard>
  );
}
