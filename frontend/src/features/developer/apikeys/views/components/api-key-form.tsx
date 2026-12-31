import * as React from "react";
import { Alert } from "@wavenexa/ui";
import { FormDialog, formatDate, type FieldConfig } from "@/shared";
import type { ApiKeyBody } from "@/features/developer/apikeys/services/api";
import { EXPIRY_OPTIONS, expiryToIso, makeApiKeySchema, type ApiKeyInput } from "@/features/developer/apikeys/models/schemas";
import type { ApiKey, ScopeGroup } from "@/features/developer/apikeys/models/types";
import { ScopePicker } from "./scope-picker";

export interface ApiKeyFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Editing this key; null creates a new one. */
  apiKey: ApiKey | null;
  groups: ScopeGroup[] | undefined;
  groupsLoading?: boolean;
  /** "API key" or "access token" (labels only). */
  noun?: string;
  requireScopes?: boolean;
  onSave: (body: Partial<ApiKeyBody>, editing: ApiKey | null) => Promise<unknown>;
}

/** Create / edit an API key or personal access token: name, description, scope picker, expiry. */
export function ApiKeyFormDialog({ open, onOpenChange, apiKey, groups, groupsLoading, noun = "API key", requireScopes, onSave }: ApiKeyFormDialogProps) {
  const editing = !!apiKey;
  const schema = React.useMemo(() => makeApiKeySchema(requireScopes), [requireScopes]);
  const expiryOptions = EXPIRY_OPTIONS.filter((o) => editing || o.value !== "keep").map((o) => ({ value: o.value, label: o.label }));

  const fields: FieldConfig<ApiKeyInput>[] = [
    { name: "name", label: "Name", type: "text", required: true, placeholder: noun === "API key" ? "CI pipeline" : "Local scripts", description: "Something that tells you where it's used." },
    { name: "description", label: "Description", type: "textarea", rows: 2, placeholder: "Optional notes" },
    {
      name: "scopes",
      label: "Scopes",
      type: "custom",
      required: requireScopes,
      description: `What this ${noun} may do. You can only grant permissions you hold yourself.`,
      render: ({ value, onChange, id, invalid }) => (
        <ScopePicker
          id={id}
          invalid={invalid}
          groups={groups}
          loading={groupsLoading}
          value={(value as string[]) ?? []}
          onChange={onChange}
          compact={noun === "API key"}
        />
      ),
    },
    {
      name: "expiry",
      label: "Expiration",
      type: "select",
      options: expiryOptions,
      description: editing && apiKey.expiresAt ? `Currently expires ${formatDate(apiKey.expiresAt)}.` : "Short-lived keys limit the damage if one leaks.",
    },
    { name: "expiresOn", label: "Expires on", type: "date", hidden: (v) => v.expiry !== "custom", required: true },
  ];

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      fixedHeight={noun === "API key"}
      title={editing ? `Edit ${apiKey.name}` : `New ${noun}`}
      description={editing ? "Changes apply immediately to requests made with this key." : `The ${noun} is shown once after you create it.`}
      intro={
        editing && apiKey.status === "EXPIRED" ? (
          <Alert variant="warning" title="This key has expired">
            Pick a new expiry to make it usable again.
          </Alert>
        ) : undefined
      }
      schema={schema}
      resetKey={`${apiKey?.id ?? "new"}-${open}`}
      defaultValues={{
        name: apiKey?.name ?? "",
        description: apiKey?.description ?? "",
        scopes: apiKey?.scopes ?? [],
        expiry: editing ? "keep" : "90",
        expiresOn: "",
      }}
      fields={fields}
      submitLabel={editing ? "Save changes" : `Create ${noun}`}
      onSubmit={async (v) => {
        const expiresAt = expiryToIso(v.expiry, v.expiresOn);
        await onSave(
          {
            name: v.name,
            description: v.description ?? null,
            scopes: v.scopes,
            ...(expiresAt !== undefined ? { expiresAt } : {}),
          },
          apiKey,
        );
        onOpenChange(false);
      }}
    />
  );
}
