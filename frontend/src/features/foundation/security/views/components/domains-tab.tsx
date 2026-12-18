import * as React from "react";
import { z } from "zod";
import { FormBuilder, SectionCard, useCan } from "@/shared";
import { useSecurityMutations } from "@/features/foundation/security/services/api";
import type { SecuritySettings } from "@/features/foundation/security/models/types";

const DOMAIN = /^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))*\.[a-z]{2,63}$/;
const schema = z.object({ allowedDomains: z.array(z.string()).max(50, "Add at most 50 domains") });

/** Email domains new members must sign up or be invited with. */
export function DomainsTab({ settings }: { settings: SecuritySettings }) {
  const canManage = useCan("security:manage");
  const { updateDomains } = useSecurityMutations();
  return (
    <SectionCard
      title="Allowed email domains"
      description="When you add domains, only people with an email address on one of them can be invited or join. Existing members are not affected. Leave empty to allow any domain."
    >
      <FormBuilder
        schema={schema}
        resetKey={settings.updatedAt}
        defaultValues={{ allowedDomains: settings.allowedDomains }}
        hideFooter={!canManage}
        submitLabel="Save domains"
        fields={[
          {
            name: "allowedDomains",
            label: "Domains",
            type: "tags",
            placeholder: canManage ? "example.com" : "Any domain",
            description: "Press Enter or comma after each domain. Sub-domains must be listed separately.",
            disabled: !canManage,
            validateTag: (d) => (DOMAIN.test(d.toLowerCase()) ? null : `${d} is not a valid domain`),
          },
        ]}
        onSubmit={(v) => updateDomains.mutateAsync(v.allowedDomains.map((d) => d.toLowerCase()))}
      />
    </SectionCard>
  );
}
