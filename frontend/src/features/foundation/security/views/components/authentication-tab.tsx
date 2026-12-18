import { branding } from "@/config/branding";
import * as React from "react";
import { z } from "zod";
import { Alert } from "@wavenexa/ui";
import { FormBuilder, SectionCard, useCan, type FieldConfig } from "@/shared";
import { useSecurityMutations } from "@/features/foundation/security/services/api";
import { LOGIN_METHODS, LOGIN_METHOD_LABELS, type SecuritySettings } from "@/features/foundation/security/models/types";

const int = (min: number, max: number, label: string) =>
  z.number({ error: `Enter ${label}` }).int("Use a whole number").min(min, `Use at least ${min}`).max(max, `Use at most ${max}`);

const schema = z.object({
  require2fa: z.boolean(),
  passwordMinLength: int(10, 64, "a minimum length"),
  passwordRequireUpper: z.boolean(),
  passwordRequireLower: z.boolean(),
  passwordRequireNumber: z.boolean(),
  passwordRequireSymbol: z.boolean(),
  passwordExpiryDays: int(7, 730, "a number of days").nullable(),
  sessionTimeoutMinutes: int(30, 43200, "a number of minutes").nullable(),
  maxSessionsPerUser: int(1, 100, "a number").nullable(),
  allowedLoginMethods: z.array(z.enum(LOGIN_METHODS)).min(1, "Allow at least one sign-in method"),
});
type Values = z.input<typeof schema>;

/** 2FA requirement, password policy, session limits and allowed sign-in methods. */
export function AuthenticationTab({ settings }: { settings: SecuritySettings }) {
  const canManage = useCan("security:manage");
  const { updateAuthentication } = useSecurityMutations();
  const methodOptions = LOGIN_METHODS.filter((m) => m !== "sso" || settings.ssoEnabled).map((m) => ({ value: m, label: LOGIN_METHOD_LABELS[m] }));

  const fields: FieldConfig<Values>[] = [
    {
      name: "require2fa",
      label: "Require two-factor authentication",
      type: "switch",
      description: "Members without 2FA are blocked from this organization until they turn it on in My account.",
      disabled: !canManage,
      wide: true,
    },
    {
      name: "passwordMinLength",
      label: "Minimum password length",
      type: "number",
      min: 10,
      max: 64,
      description: "Applied when members set or change a password. The platform minimum is 10.",
      disabled: !canManage,
    },
    {
      name: "passwordExpiryDays",
      label: "Password expiry (days)",
      type: "number",
      min: 7,
      max: 730,
      placeholder: "Never",
      description: "Leave empty for passwords that never expire.",
      disabled: !canManage,
    },
    { name: "passwordRequireUpper", label: "Upper-case letter", type: "switch", disabled: !canManage },
    { name: "passwordRequireLower", label: "Lower-case letter", type: "switch", disabled: !canManage },
    { name: "passwordRequireNumber", label: "Number", type: "switch", disabled: !canManage },
    { name: "passwordRequireSymbol", label: "Symbol", type: "switch", disabled: !canManage },
    {
      name: "sessionTimeoutMinutes",
      label: "Idle session timeout (minutes)",
      type: "number",
      min: 30,
      max: 43200,
      placeholder: "Platform default",
      description: "Sessions unused for longer than this are signed out (minimum 30).",
      disabled: !canManage,
    },
    {
      name: "maxSessionsPerUser",
      label: "Max sessions per member",
      type: "number",
      min: 1,
      max: 100,
      placeholder: "Unlimited",
      description: "Signing in on another device beyond this signs out the least recently used one.",
      disabled: !canManage,
    },
    {
      name: "allowedLoginMethods",
      label: "Allowed sign-in methods",
      type: "multiselect",
      options: methodOptions,
      description: settings.ssoEnabled ? undefined : "Single sign-on becomes available once you configure it in the SSO tab.",
      disabled: !canManage,
      wide: true,
    },
  ];

  return (
    <SectionCard
      title="Authentication"
      description="Rules for how members sign in. Account-wide rules (password length, expiry, session limits) apply the strictest policy of every organization a person belongs to."
    >
      <Alert variant="info" title="Character requirements">
        Every {branding.name} account already needs upper- and lower-case letters, a number and a symbol. The switches below record your
        organization&apos;s policy and count towards its security score.
      </Alert>
      <FormBuilder
        schema={schema}
        columns={2}
        resetKey={settings.updatedAt}
        defaultValues={{
          require2fa: settings.require2fa,
          passwordMinLength: settings.passwordMinLength,
          passwordRequireUpper: settings.passwordRequireUpper,
          passwordRequireLower: settings.passwordRequireLower,
          passwordRequireNumber: settings.passwordRequireNumber,
          passwordRequireSymbol: settings.passwordRequireSymbol,
          passwordExpiryDays: settings.passwordExpiryDays,
          sessionTimeoutMinutes: settings.sessionTimeoutMinutes,
          maxSessionsPerUser: settings.maxSessionsPerUser,
          allowedLoginMethods: settings.allowedLoginMethods,
        }}
        fields={fields}
        hideFooter={!canManage}
        submitLabel="Save policy"
        onSubmit={(v) => updateAuthentication.mutateAsync(v)}
      />
    </SectionCard>
  );
}
