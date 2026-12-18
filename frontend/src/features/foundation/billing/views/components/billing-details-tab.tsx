import * as React from "react";
import { z } from "zod";
import { Skeleton } from "@wavenexa/ui";
import { ErrorState, FormBuilder, SectionCard, useCan } from "@/shared";
import { useReferenceOptions } from "@/features/organization/services/hooks/use-reference-options";
import { useBillingAccount, useBillingMutations } from "@/features/foundation/billing/services/api";

const text = (max: number) => z.string().trim().max(max, `Keep it under ${max} characters`);
const schema = z.object({
  billingEmail: z.union([z.literal(""), z.email("Enter a valid email address").max(254)]),
  companyName: text(200),
  taxId: text(50).regex(/^[A-Za-z0-9 .\-/]*$/, "Use letters, digits, spaces, . - /"),
  addressLine1: text(200),
  addressLine2: text(200),
  city: text(100),
  region: text(100),
  postalCode: text(20),
  country: z.string().nullable(),
  currency: z.enum(["USD", "INR"]),
});

const orNull = (s: string) => (s.trim() === "" ? null : s.trim());

/** Who invoices are addressed to, tax ID and the billing currency. */
export function BillingDetailsTab() {
  const { data, isLoading, error, refetch } = useBillingAccount();
  const canManage = useCan("billing:manage");
  const { updateAccount } = useBillingMutations();
  const { countries } = useReferenceOptions();

  if (isLoading) return <Skeleton className="h-96 rounded-2xl" />;
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />;

  return (
    <SectionCard title="Billing details" description="Printed on every invoice and receipt. Invoices are emailed to the billing email.">
      <FormBuilder
        schema={schema}
        columns={2}
        resetKey={data.updatedAt}
        hideFooter={!canManage}
        submitLabel="Save details"
        defaultValues={{
          billingEmail: data.billingEmail ?? "",
          companyName: data.companyName ?? "",
          taxId: data.taxId ?? "",
          addressLine1: data.addressLine1 ?? "",
          addressLine2: data.addressLine2 ?? "",
          city: data.city ?? "",
          region: data.region ?? "",
          postalCode: data.postalCode ?? "",
          country: data.country,
          currency: data.currency,
        }}
        fields={[
          { name: "billingEmail", label: "Billing email", type: "email", placeholder: "accounts@company.com", disabled: !canManage },
          { name: "companyName", label: "Legal company name", type: "text", disabled: !canManage },
          { name: "taxId", label: "Tax ID", type: "text", placeholder: "GSTIN, VAT or EIN", disabled: !canManage },
          {
            name: "currency",
            label: "Billing currency",
            type: "select",
            options: [
              { value: "USD", label: "US dollar (USD)" },
              { value: "INR", label: "Indian rupee (INR)" },
            ],
            description: "Applies to new invoices and plan prices.",
            disabled: !canManage,
          },
          { name: "addressLine1", label: "Address line 1", type: "text", wide: true, disabled: !canManage },
          { name: "addressLine2", label: "Address line 2", type: "text", wide: true, disabled: !canManage },
          { name: "city", label: "City", type: "text", disabled: !canManage },
          { name: "region", label: "State / region", type: "text", disabled: !canManage },
          { name: "postalCode", label: "Postal code", type: "text", disabled: !canManage },
          { name: "country", label: "Country", type: "combobox", options: countries, placeholder: "Select a country", disabled: !canManage },
        ]}
        onSubmit={(v) =>
          updateAccount.mutateAsync({
            billingEmail: orNull(v.billingEmail),
            companyName: orNull(v.companyName),
            taxId: orNull(v.taxId),
            addressLine1: orNull(v.addressLine1),
            addressLine2: orNull(v.addressLine2),
            city: orNull(v.city),
            region: orNull(v.region),
            postalCode: orNull(v.postalCode),
            country: v.country,
            currency: v.currency,
          })
        }
      />
    </SectionCard>
  );
}
