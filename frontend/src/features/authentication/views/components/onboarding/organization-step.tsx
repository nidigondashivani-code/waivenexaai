import * as React from "react";
import { Alert, Button, FormField, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@wavenexa/ui";
import { ArrowRight, Building2 } from "lucide-react";
import { AuthHeading } from "@/features/authentication/views/components/auth-shell";
import type { OrganizationSize } from "@/services/api/types";
import { slugify, validateSlug } from "@/shared/services/utils/validation";
import type { OnboardingDraft } from "./draft";

const SIZES: { value: OrganizationSize; label: string }[] = [
  { value: "SIZE_1_10", label: "1–10 people" },
  { value: "SIZE_11_50", label: "11–50 people" },
  { value: "SIZE_51_200", label: "51–200 people" },
  { value: "SIZE_201_1000", label: "201–1,000 people" },
  { value: "SIZE_1001_PLUS", label: "1,000+ people" },
];

const INDUSTRIES = ["SaaS & Technology", "Financial services", "Healthcare", "Real estate", "Education", "E-commerce & Retail", "Agency", "Other"];

type Value = OnboardingDraft["organization"];

/** Step 1: the tenant's name, URL, size and industry. Nothing is created until the launch step. */
export function OrganizationStep({
  value,
  firstName,
  serverError,
  onChange,
  onNext,
}: {
  value: Value;
  firstName?: string;
  /** Error carried back from the launch step, e.g. the URL turned out to be taken. */
  serverError?: { slug?: string; form?: string };
  onChange: (value: Value) => void;
  onNext: () => void;
}) {
  const [errors, setErrors] = React.useState<{ name?: string; slug?: string }>({});
  const slug = value.slugEdited ? value.slug : slugify(value.name);
  const set = (patch: Partial<Value>) => onChange({ ...value, ...patch });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const next = {
      name: value.name.trim().length < 2 ? "Enter your organization's name." : undefined,
      slug: validateSlug(slug) ?? undefined,
    };
    if (next.name || next.slug) return setErrors(next);
    set({ name: value.name.trim(), slug });
    onNext();
  }

  return (
    <>
      <AuthHeading
        icon={<Building2 />}
        kicker={`Welcome${firstName ? `, ${firstName}` : ""}`}
        title="Set up your"
        highlight="organization."
        description="Your organization is your private tenant: it holds billing, members and every workspace your teams create."
      />
      <form noValidate onSubmit={submit} className="grid gap-5">
        {serverError?.form && <Alert variant="destructive" title={serverError.form} />}
        <FormField label="Organization name" error={errors.name} required>
          <Input
            placeholder="Acme Inc."
            value={value.name}
            autoComplete="organization"
            onChange={(e) => {
              set({ name: e.target.value });
              setErrors((er) => ({ ...er, name: undefined }));
            }}
            autoFocus
          />
        </FormField>
        <FormField label="Organization URL" error={errors.slug ?? serverError?.slug} description="Lowercase letters, numbers and dashes." required>
          <Input
            placeholder="acme"
            value={slug}
            onChange={(e) => {
              set({ slugEdited: true, slug: slugify(e.target.value) });
              setErrors((er) => ({ ...er, slug: undefined }));
            }}
            endAdornment={<span className="pr-1 font-mono text-2xs">.wavenexa.ai</span>}
          />
        </FormField>
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField label="Company size">
            <Select value={value.size} onValueChange={(v) => set({ size: v as OrganizationSize })}>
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
            <Select value={value.industry} onValueChange={(industry) => set({ industry })}>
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
        <Button type="submit" size="lg" fullWidth rightIcon={<ArrowRight />}>
          Continue
        </Button>
      </form>
    </>
  );
}
