import * as React from "react";
import { Button, FormField, Input } from "@wavenexa/ui";
import { ArrowLeft, ArrowRight, LayoutGrid } from "lucide-react";
import { AuthHeading } from "@/features/authentication/views/components/auth-shell";
import { slugify, validateSlug } from "@/shared/services/utils/validation";

const SUGGESTIONS = ["Sales", "Customer Support", "Marketing", "Operations"];

/** Step 3: the first workspace inside the tenant (agents, numbers and contacts are scoped to it). */
export function WorkspaceStep({
  value,
  organizationSlug,
  serverError,
  onChange,
  onBack,
  onNext,
}: {
  value: string;
  organizationSlug: string;
  serverError?: string;
  onChange: (name: string) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const [error, setError] = React.useState<string | undefined>();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const invalid = value.trim().length < 2 ? "Enter a workspace name." : validateSlug(slugify(value));
    if (invalid) return setError(invalid);
    onChange(value.trim());
    onNext();
  }

  return (
    <>
      <AuthHeading
        icon={<LayoutGrid />}
        kicker="Your first workspace"
        title="Where will your team"
        highlight="work?"
        description="Workspaces keep agents, phone numbers and contacts separate for each team. You can add more later."
      />
      <form noValidate onSubmit={submit} className="grid gap-5">
        <FormField
          label="Workspace name"
          error={error ?? serverError}
          description={value ? `URL: ${organizationSlug}/${slugify(value)}` : undefined}
          required
        >
          <Input
            placeholder="e.g. Sales"
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
              setError(undefined);
            }}
            autoFocus
          />
        </FormField>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Suggestions">
          {SUGGESTIONS.map((s) => (
            <Button
              key={s}
              type="button"
              size="xs"
              variant={value === s ? "soft" : "outline"}
              aria-pressed={value === s}
              onClick={() => {
                onChange(s);
                setError(undefined);
              }}
            >
              {s}
            </Button>
          ))}
        </div>
        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          <Button type="button" variant="ghost" size="lg" leftIcon={<ArrowLeft />} onClick={onBack}>
            Back
          </Button>
          <Button type="submit" size="lg" className="sm:flex-1" rightIcon={<ArrowRight />}>
            Review &amp; launch
          </Button>
        </div>
      </form>
    </>
  );
}
