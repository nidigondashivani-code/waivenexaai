"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Alert, Button, FormField, Input, Spinner, toast } from "@wavenexa/ui-components";
import { ArrowRight, LayoutGrid } from "lucide-react";
import { AuthHeading, AuthShell } from "@/components/auth-shell";
import { OnboardingSteps } from "@/components/onboarding-steps";
import { orgApi } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";
import { useRequireAuth } from "@/lib/auth/auth-provider";
import { slugify, validateSlug } from "@/lib/validation";

const SUGGESTIONS = ["Sales", "Customer Support", "Marketing", "Operations"];
const CAN_CREATE = new Set(["OWNER", "ADMIN"]);

function WorkspaceOnboarding() {
  const router = useRouter();
  const params = useSearchParams();
  const { status, memberships } = useRequireAuth();
  const [name, setName] = React.useState("");
  const [errors, setErrors] = React.useState<{ name?: string; form?: string }>({});
  const [submitting, setSubmitting] = React.useState(false);

  const membership = memberships.find((m) => m.organization.id === params.get("org")) ?? memberships.find((m) => CAN_CREATE.has(m.role));

  React.useEffect(() => {
    if (status === "authenticated" && memberships.length === 0) router.replace("/onboarding/organization");
  }, [status, memberships.length, router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!membership) return;
    const slug = slugify(name);
    const invalid = name.trim().length < 2 ? "Enter a workspace name." : validateSlug(slug);
    if (invalid) return setErrors({ name: invalid });
    setSubmitting(true);
    setErrors({});
    try {
      await orgApi.createWorkspace(membership.organization.id, { name: name.trim(), slug });
      toast.success("Workspace created", { description: `${name.trim()} is ready.` });
      router.push("/account");
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      if (apiErr?.status === 409) setErrors({ name: "A workspace with this name already exists." });
      else if (apiErr?.code === "INSUFFICIENT_ROLE" || apiErr?.code === "NOT_A_MEMBER") setErrors({ form: "You need admin access to create workspaces." });
      else setErrors({ form: apiErr?.messages.join(" ") ?? "Something went wrong. Please try again." });
    } finally {
      setSubmitting(false);
    }
  }

  if (status !== "authenticated" || !membership) {
    return (
      <div className="grid place-items-center py-16">
        <Spinner size="lg" className="text-primary" />
      </div>
    );
  }

  return (
    <>
      <OnboardingSteps current={2} />
      <AuthHeading
        icon={<LayoutGrid />}
        kicker={membership.organization.name}
        title="Create your first"
        highlight="workspace."
        description="Workspaces keep agents, numbers and contacts separate for each team. You can add more later."
      />
      <form noValidate onSubmit={onSubmit} className="grid gap-5">
        {!CAN_CREATE.has(membership.role) && <Alert variant="warning" title="Only owners and admins can create workspaces." />}
        {errors.form && <Alert variant="destructive" title={errors.form} />}
        <FormField label="Workspace name" error={errors.name} description={name ? `URL: ${membership.organization.slug}/${slugify(name)}` : undefined} required>
          <Input placeholder="e.g. Sales" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </FormField>
        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <Button key={s} type="button" size="xs" variant={name === s ? "soft" : "outline"} onClick={() => setName(s)}>
              {s}
            </Button>
          ))}
        </div>
        <Button type="submit" size="lg" fullWidth loading={submitting} disabled={!CAN_CREATE.has(membership.role)} rightIcon={<ArrowRight />}>
          Create workspace
        </Button>
        <Button type="button" variant="ghost" fullWidth onClick={() => router.push("/account")}>
          Skip for now
        </Button>
      </form>
    </>
  );
}

export default function WorkspaceOnboardingPage() {
  return (
    <AuthShell>
      <React.Suspense>
        <WorkspaceOnboarding />
      </React.Suspense>
    </AuthShell>
  );
}
