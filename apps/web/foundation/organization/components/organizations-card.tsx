"use client";

import Link from "next/link";
import { Avatar, Badge, Button, toast } from "@wavenexa/ui-components";
import { Plus } from "lucide-react";
import { useActiveOrganization } from "@/components/dashboard/organization-context";
import { routes } from "@/config/routes";
import { ROLE_LABELS } from "../../shared/types";
import { SectionCard, useAppRole, useOrg } from "../../shared";

/** Who runs several organizations: super admins, and owners (what a super admin is when the account carries no app role). */
export function useManagesOrganizations(): boolean {
  const appRole = useAppRole();
  const { role } = useOrg();
  return appRole === "SUPER_ADMIN" || role === "OWNER";
}

export function NewOrganizationButton() {
  return (
    <Button asChild>
      <Link href={`${routes.onboarding}?new=1`}>
        <Plus />
        New organization
      </Link>
    </Button>
  );
}

/** Every organization the person belongs to. Opening one scopes the whole dashboard to it. */
export function OrganizationsCard() {
  const { memberships, active, switchTo } = useActiveOrganization();
  return (
    <SectionCard
      title={`Your organizations (${memberships.length})`}
      description="Each organization has its own people, workspaces, billing and data. Open one to manage it."
    >
      <ul className="max-h-96 divide-y divide-border overflow-y-auto scrollbar-thin" aria-label="Your organizations">
        {memberships.map(({ id, role, organization }) => {
          const current = organization.id === active.organization.id;
          return (
            <li key={id} aria-current={current || undefined} className="flex items-center gap-3 py-3">
              <Avatar name={organization.name} shape="square" size="sm" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{organization.name}</div>
                <div className="truncate font-mono text-2xs text-muted-foreground">{organization.slug}</div>
              </div>
              <Badge variant="secondary" size="sm" className="hidden sm:inline-flex">
                {ROLE_LABELS[role]}
              </Badge>
              {current ? (
                <Badge size="sm">Current</Badge>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`Open ${organization.name}`}
                  onClick={() => {
                    switchTo(organization.id);
                    toast.success(`Now managing ${organization.name}`);
                  }}
                >
                  Open
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}
