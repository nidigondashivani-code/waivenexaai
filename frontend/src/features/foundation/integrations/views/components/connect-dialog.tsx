import { branding } from "@/config/branding";
import * as React from "react";
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@wavenexa/ui";
import { ExternalLink, ShieldCheck } from "lucide-react";
import { ApiError } from "@/services/api/client";
import { FormDialog, type FieldConfig } from "@/shared";
import { useIntegrationMutations } from "@/features/foundation/integrations/services/api";
import { compactFields, connectSchema, type ConnectInput } from "@/features/foundation/integrations/models/schemas";
import { hasCredentials, isOAuth, oauthBlocked, oauthEnvPrefix, type IntegrationProvider } from "@/features/foundation/integrations/models/types";
import { ProviderLogo } from "./provider-badges";

export interface ConnectDialogProps {
  provider: IntegrationProvider | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Connect or update credentials. OAuth providers without fields get a "Connect with X" button;
 * every other provider (including custom OAuth, which needs its client details first) gets a form
 * generated from `provider.fields`.
 */
export function ConnectDialog({ provider, open, onOpenChange }: ConnectDialogProps) {
  if (!provider) return null;
  if (isOAuth(provider) && provider.fields.length === 0) return <OAuthConnectDialog provider={provider} open={open} onOpenChange={onOpenChange} />;
  return <CredentialsDialog provider={provider} open={open} onOpenChange={onOpenChange} />;
}

export function NotConfiguredNotice({ provider }: { provider: IntegrationProvider }) {
  const prefix = oauthEnvPrefix(provider.key);
  return (
    <Alert variant="warning" title="OAuth isn't configured on this server">
      A server administrator must set <code className="rounded bg-muted px-1 font-mono text-xs">{prefix}_CLIENT_ID</code> and{" "}
      <code className="rounded bg-muted px-1 font-mono text-xs">{prefix}_CLIENT_SECRET</code> on the API before {provider.name} can be connected.
    </Alert>
  );
}

function OAuthConnectDialog({ provider, open, onOpenChange }: { provider: IntegrationProvider; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { startOAuth } = useIntegrationMutations();
  const blocked = oauthBlocked(provider);
  const reconnecting = hasCredentials(provider);
  return (
    <Dialog open={open} onOpenChange={(o) => !startOAuth.isPending && onOpenChange(o)}>
      <DialogContent size="md">
        <DialogHeader>
          <div className="mb-2 flex items-center gap-3">
            <ProviderLogo provider={provider} />
            <Badge variant="secondary" size="sm">
              {provider.category}
            </Badge>
          </div>
          <DialogTitle>{reconnecting ? `Reconnect ${provider.name}` : `Connect ${provider.name}`}</DialogTitle>
          <DialogDescription>{provider.description}</DialogDescription>
        </DialogHeader>
        {blocked ? (
          <NotConfiguredNotice provider={provider} />
        ) : (
          <div className="grid gap-3 rounded-xl border border-border bg-muted/30 p-4 text-sm">
            <p className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              <span>
                You&apos;ll be sent to {provider.name} to approve access, then brought back here. {branding.name} never sees your {provider.name} password.
              </span>
            </p>
            {provider.scopes.length > 0 && (
              <div className="grid gap-1.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Requested permissions</p>
                <ul className="flex flex-wrap gap-1.5" aria-label="Requested scopes">
                  {provider.scopes.map((s) => (
                    <li key={s}>
                      <Badge variant="outline" size="sm" className="font-mono">
                        {s}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
        <DialogFooter className="sm:justify-between">
          <Button asChild variant="link" size="sm" rightIcon={<ExternalLink />}>
            <a href={provider.docsUrl} target="_blank" rel="noopener noreferrer">
              Documentation
            </a>
          </Button>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={startOAuth.isPending}>
              Cancel
            </Button>
            <Button disabled={blocked} loading={startOAuth.isPending} onClick={() => startOAuth.mutate({ key: provider.key })}>
              Connect with {provider.name}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CredentialsDialog({ provider, open, onOpenChange }: { provider: IntegrationProvider; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { connect, startOAuth } = useIntegrationMutations();
  const existing = hasCredentials(provider);
  const oauth = isOAuth(provider);
  const schema = React.useMemo(() => connectSchema(provider.fields, existing), [provider.fields, existing]);
  const hints = provider.connection?.credentialHints ?? {};
  const config = provider.connection?.config ?? {};

  const fields: FieldConfig<ConnectInput>[] = [
    ...(oauth
      ? []
      : [
          {
            name: "accountLabel",
            label: "Connection name",
            type: "text",
            placeholder: `e.g. ${provider.name} production`,
            description: "Optional. Helps your team recognise this connection.",
          } satisfies FieldConfig<ConnectInput>,
        ]),
    ...provider.fields.map(
      (f): FieldConfig<ConnectInput> => ({
        name: `fields.${f.key}` as FieldConfig<ConnectInput>["name"],
        label: f.label,
        type: f.secret || f.type === "password" ? "password" : f.type,
        required: f.required && !(f.secret && existing),
        placeholder: f.secret && existing && hints[f.key] ? hints[f.key] : f.placeholder,
        autoComplete: f.secret ? "new-password" : "off",
        description:
          f.secret && existing ? (
            <>
              {f.help ? `${f.help} ` : ""}Leave blank to keep the current value{hints[f.key] ? ` (${hints[f.key]})` : ""}.
            </>
          ) : (
            f.help
          ),
      }),
    ),
  ];

  const defaultValues: ConnectInput = {
    accountLabel: provider.connection?.accountLabel ?? "",
    fields: Object.fromEntries(provider.fields.map((f) => [f.key, f.secret ? "" : (config[f.key] ?? "")])),
  };

  const intro = (
    <div className="grid gap-3">
      <div className="flex items-center gap-3">
        <ProviderLogo provider={provider} size="sm" />
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">{provider.description}</p>
      </div>
      {oauth && (
        <Alert variant="info" title="Authorization required">
          After saving these details you&apos;ll be sent to the provider to approve access, then brought back here.
        </Alert>
      )}
      <a href={provider.docsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1 text-xs font-semibold text-primary hover:underline">
        Where do I find these? <ExternalLink className="size-3" aria-hidden />
      </a>
    </div>
  );

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={existing ? `Update ${provider.name} credentials` : `Connect ${provider.name}`}
      description={
        existing
          ? "Saved secrets are never shown again. Enter a new value only for what you want to change."
          : "Credentials are verified with the provider and encrypted at rest."
      }
      intro={intro}
      schema={schema}
      resetKey={`${provider.key}-${open}-${provider.connection?.updatedAt ?? "new"}`}
      defaultValues={defaultValues}
      fields={fields}
      submitLabel={oauth ? `Continue to ${provider.name}` : existing ? "Save and verify" : "Connect"}
      onSubmit={async (values, form) => {
        const payload = compactFields(values.fields as Record<string, string>);
        try {
          if (oauth) {
            await startOAuth.mutateAsync({ key: provider.key, fields: payload, silent: true });
            return;
          }
          await connect.mutateAsync({ key: provider.key, body: { fields: payload, accountLabel: values.accountLabel || undefined } });
          onOpenChange(false);
        } catch (err) {
          if (err instanceof ApiError && err.code === "INTEGRATION_INVALID_FIELDS") {
            const map = (err.details?.fields ?? {}) as Record<string, unknown>;
            let matched = false;
            for (const [key, message] of Object.entries(map)) {
              if (!provider.fields.some((f) => f.key === key)) continue;
              form.setError(`fields.${key}` as FieldConfig<ConnectInput>["name"], { message: String(message) });
              matched = true;
            }
            if (matched) return;
          }
          throw err;
        }
      }}
    />
  );
}
