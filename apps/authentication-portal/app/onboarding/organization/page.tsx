"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, FormField, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Spinner } from "@wavenexa/ui-components";
import { ArrowRight, Building2 } from "lucide-react";
import { AuthHeading, AuthShell } from "@/components/auth-shell";
import { OnboardingSteps } from "@/components/onboarding-steps";
import { orgApi } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";
import type { OrganizationSize } from "@/lib/api/types";
import { useRequireAuth } from "@/lib/auth/auth-provider";
import { slugify, validateSlug } from "@/lib/validation";

const SIZES: { value: OrganizationSize; label: string }[] = [
  { value: "SIZE_1_10", label: "1–10 people" },
  { value: "SIZE_11_50", label: "11–50 people" },
  { value: "SIZE_51_200", label: "51–200 people" },
  { value: "SIZE_201_1000", label: "201–1,000 people" },
  { value: "SIZE_1001_PLUS", label: "1,000+ people" },
];

const INDUSTRIES = ["SaaS & Technology", "Financial services", "Healthcare", "Real estate", "Education", "E-commerce & Retail", "Agency", "Other"];

export default function OrganizationOnboardingPage() {
  const router = useRouter();
  const { status, user, reload } = useRequireAuth();
  const [name, setName] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [slugEdited, setSlugEdited] = React.useState(false);
  const [size, setSize] = React.useState<OrganizationSize | "">("");
  const [industry, setIndustry] = React.useState("");
  const [errors, setErrors] = React.useState<{ name?: string; slug?: string; form?: string }>({});
  const [submitting, setSubmitting] = React.useState(false);

  const effectiveSlug = slugEdited ? slug : slugify(name);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const next = {
      name: name.trim().length < 2 ? "Enter your organization's name." : undefined,
      slug: validateSlug(effectiveSlug) ?? undefined,
    };
    if (next.name || next.slug) return setErrors(next);
    setSubmitting(true);
    setErrors({});
    try {
      const org = await orgApi.create({ name: name.trim(), slug: effectiveSlug, size: size || undefined, industry: industry || undefined });
      await reload();
      router.push(`/onboarding/workspace?org=${org.id}`);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      if (apiErr?.code === "SLUG_TAKEN" || apiErr?.status === 409) setErrors({ slug: "This URL is taken. Try another." });
      else setErrors({ form: apiErr?.messages.join(" ") ?? "Something went wrong. Please try again." });
    } finally {
      setSubmitting(false);
    }
  }

  if (status !== "authenticated") {
    return (
      <AuthShell>
        <div className="grid place-items-center py-16">
          <Spinner size="lg" className="text-primary" />
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <OnboardingSteps current={1} />
      <AuthHeading
        icon={<Building2 />}
        kicker={`Welcome, ${user?.name.split(" ")[0] ?? "there"}`}
        title="Set up your"
        highlight="organization."
        description="Your organization holds billing, members and every workspace your teams create."
      />
      <form noValidate onSubmit={onSubmit} className="grid gap-5">
        {errors.form && <Alert variant="destructive" title={errors.form} />}
        <FormField label="Organization name" error={errors.name} required>
          <Input placeholder="Acme Inc." value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </FormField>
        <FormField label="Organization URL" error={errors.slug} description="Lowercase letters, numbers and dashes." required>
          <Input
            placeholder="acme"
            value={effectiveSlug}
            onChange={(e) => {
              setSlugEdited(true);
              setSlug(slugify(e.target.value));
            }}
            endAdornment={<span className="pr-1 font-mono text-2xs">.wavenexa.ai</span>}
          />
        </FormField>
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField label="Company size">
            <Select value={size} onValueChange={(v) => setSize(v as OrganizationSize)}>
              <SelectTrigger>
                <SelectValue placeholder="Select size" />
              </SelectTrigger>
              <SelectContent>
                {SIZES.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Industry">
            <Select value={industry} onValueChange={setIndustry}>
              <SelectTrigger>
                <SelectValue placeholder="Select industry" />
              </SelectTrigger>
              <SelectContent>
                {INDUSTRIES.map((i) => (
                  <SelectItem key={i} value={i}>
                    {i}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
        </div>
        <Button type="submit" size="lg" fullWidth loading={submitting} rightIcon={<ArrowRight />}>
          Create organization
        </Button>
      </form>
    </AuthShell>
  );
}
