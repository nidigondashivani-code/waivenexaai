import * as React from "react";
import { z } from "zod";
import { Alert, Badge, Button } from "@wavenexa/ui";
import { PlugZap, Trash2 } from "lucide-react";
import { CopyButton, FormBuilder, KeyValue, SectionCard, useCan, useConfirm } from "@/shared";
import { useSecurityMutations } from "@/features/foundation/security/services/api";
import type { OidcDiscovery, SecuritySettings } from "@/features/foundation/security/models/types";

const schema = (secretSet: boolean) =>
  z.object({
    issuer: z
      .string()
      .trim()
      .min(1, "Enter the issuer URL")
      .max(500)
      .regex(/^https:\/\/\S+$/, "The issuer must be an https:// URL"),
    clientId: z.string().trim().min(1, "Enter the client ID").max(255).regex(/^\S+$/, "The client ID cannot contain spaces"),
    clientSecret: z
      .string()
      .max(1000)
      .refine((v) => secretSet || v.trim().length > 0, { message: "Enter the client secret" }),
    enabled: z.boolean(),
    autoProvision: z.boolean(),
  });

function UrlRow({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="grid gap-1">
      <span className="text-sm font-semibold">{label}</span>
      <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2">
        <code className="min-w-0 flex-1 truncate font-mono text-xs">{value}</code>
        <CopyButton value={value} label={`Copy ${label.toLowerCase()}`} />
      </div>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

/** OpenID Connect single sign-on with the organization's identity provider. SAML is not offered. */
export function SsoTab({ settings }: { settings: SecuritySettings }) {
  const canManage = useCan("security:manage");
  const confirm = useConfirm();
  const { updateSso, testSso, removeSso } = useSecurityMutations();
  const [discovery, setDiscovery] = React.useState<OidcDiscovery | null>(null);
  const configured = settings.ssoProtocol === "oidc" && !!settings.ssoIssuer;

  return (
    <div className="grid gap-6">
      <SectionCard
        title="Single sign-on (OpenID Connect)"
        description="Let members sign in with your identity provider, such as Okta, Microsoft Entra ID, Google Workspace, Auth0 or Keycloak."
        action={
          configured ? (
            <Badge variant={settings.ssoEnabled ? "success" : "secondary"} dot>
              {settings.ssoEnabled ? "Active" : "Turned off"}
            </Badge>
          ) : (
            <Badge variant="secondary">Not set up</Badge>
          )
        }
      >
        <div className="grid gap-4">
          {settings.ssoRedirectUri && (
            <UrlRow
              label="Redirect URI"
              value={settings.ssoRedirectUri}
              hint="Register this as the sign-in redirect (callback) URL of the application you create in your identity provider."
            />
          )}
          {settings.ssoSignInUrl && settings.ssoEnabled && (
            <UrlRow label="Sign-in link" value={settings.ssoSignInUrl} hint="Share this link with members, or add it as a tile in your identity provider's app launcher." />
          )}
          <Alert variant="neutral" title="Who can sign in with SSO">
            People who are already active members only of this organization, plus new people when automatic provisioning is on (limited to your
            allowed email domains if you set any). Accounts that also belong to other organizations keep using their own sign-in. Members with
            two-factor authentication still enter their code.
          </Alert>
        </div>
        <FormBuilder
          schema={schema(settings.ssoClientSecretSet)}
          columns={2}
          resetKey={settings.updatedAt}
          defaultValues={{
            issuer: settings.ssoIssuer ?? "",
            clientId: settings.ssoClientId ?? "",
            clientSecret: "",
            enabled: configured ? settings.ssoEnabled : true,
            autoProvision: settings.ssoAutoProvision,
          }}
          hideFooter={!canManage}
          submitLabel={configured ? "Save changes" : "Connect provider"}
          fields={[
            {
              name: "issuer",
              label: "Issuer URL",
              type: "url",
              placeholder: "https://your-company.okta.com",
              description: "We read <issuer>/.well-known/openid-configuration to find the endpoints.",
              required: true,
              wide: true,
              disabled: !canManage,
            },
            { name: "clientId", label: "Client ID", type: "text", required: true, disabled: !canManage },
            {
              name: "clientSecret",
              label: "Client secret",
              type: "password",
              placeholder: settings.ssoClientSecretSet ? "Saved — leave empty to keep it" : undefined,
              description: "Stored encrypted and never shown again.",
              required: !settings.ssoClientSecretSet,
              autoComplete: "off",
              disabled: !canManage,
            },
            { name: "enabled", label: "Allow SSO sign-in", type: "switch", description: "Turn off to pause SSO without losing the configuration.", disabled: !canManage },
            {
              name: "autoProvision",
              label: "Create accounts automatically",
              type: "switch",
              description: "People your provider vouches for join as Employees on first sign-in.",
              disabled: !canManage,
            },
          ]}
          onSubmit={async (v) => {
            const res = await updateSso.mutateAsync({
              protocol: "oidc",
              issuer: v.issuer,
              clientId: v.clientId,
              clientSecret: v.clientSecret.trim() || undefined,
              enabled: v.enabled,
              autoProvision: v.autoProvision,
            });
            setDiscovery(res.discovery);
          }}
        />
        {configured && canManage && (
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <Button variant="outline" leftIcon={<PlugZap />} loading={testSso.isPending} onClick={() => testSso.mutate(undefined, { onSuccess: setDiscovery })}>
              Test connection
            </Button>
            <Button
              variant="ghost"
              className="text-destructive"
              leftIcon={<Trash2 />}
              onClick={() =>
                confirm({
                  title: "Remove single sign-on?",
                  description: "The provider settings and secret are deleted and SSO is removed from the allowed sign-in methods. Members sign in with their other methods.",
                  confirmLabel: "Remove",
                  destructive: true,
                  onConfirm: async () => {
                    await removeSso.mutateAsync();
                    setDiscovery(null);
                  },
                })
              }
            >
              Remove SSO
            </Button>
          </div>
        )}
        {discovery && (
          <Alert variant="success" title="Provider discovered">
            <KeyValue
              className="mt-2"
              items={[
                { label: "Issuer", value: <span className="break-all font-mono text-xs">{discovery.issuer}</span> },
                { label: "Authorization endpoint", value: <span className="break-all font-mono text-xs">{discovery.authorizationEndpoint}</span> },
                { label: "Token endpoint", value: <span className="break-all font-mono text-xs">{discovery.tokenEndpoint}</span> },
              ]}
            />
          </Alert>
        )}
      </SectionCard>

      <SectionCard title="SAML 2.0" description="SAML single sign-on is not available. Most identity providers that support SAML also support OpenID Connect, which you can set up above.">
        <Badge variant="secondary" className="w-fit">
          Not supported
        </Badge>
      </SectionCard>
    </div>
  );
}
