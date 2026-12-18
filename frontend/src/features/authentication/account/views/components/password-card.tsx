import * as React from "react";
import { z } from "zod";
import { Alert, Badge } from "@wavenexa/ui";
import { KeyRound } from "lucide-react";
import { FormBuilder, SectionCard, TimeAgo, formatDate, type FieldConfig } from "@/shared";
import { useAccountMutations } from "@/features/authentication/account/services/api";
import type { AccountSecurity } from "@/features/authentication/account/models/types";

function passwordSchema(minLength: number, hasPassword: boolean) {
  return z
    .object({
      currentPassword: hasPassword ? z.string().min(1, "Enter your current password") : z.string().optional(),
      newPassword: z
        .string()
        .min(minLength, `Use at least ${minLength} characters`)
        .max(128, "Use 128 characters or fewer")
        .regex(/\p{Ll}/u, "Add a lowercase letter")
        .regex(/\p{Lu}/u, "Add an uppercase letter")
        .regex(/\p{Nd}/u, "Add a number")
        .regex(/[^\p{L}\p{Nd}]/u, "Add a symbol"),
      confirmPassword: z.string(),
    })
    .refine((v) => v.newPassword === v.confirmPassword, { path: ["confirmPassword"], message: "Passwords don't match" });
}
type PasswordValues = z.input<ReturnType<typeof passwordSchema>>;

/** Change (or, for accounts created with Google / Microsoft / GitHub, set) the password. */
export function PasswordCard({ security }: { security: AccountSecurity }) {
  const { changePassword } = useAccountMutations();
  const [resetKey, setResetKey] = React.useState(0);
  const min = security.policy.passwordMinLength;
  const schema = React.useMemo(() => passwordSchema(min, security.hasPassword), [min, security.hasPassword]);

  const fields: FieldConfig<PasswordValues>[] = [
    { name: "currentPassword", label: "Current password", type: "password", autoComplete: "current-password", required: true, hidden: () => !security.hasPassword },
    {
      name: "newPassword",
      label: "New password",
      type: "password",
      required: true,
      description: `At least ${min} characters with upper and lower case letters, a number and a symbol.`,
    },
    { name: "confirmPassword", label: "Confirm new password", type: "password", required: true },
  ];

  return (
    <SectionCard
      title={security.hasPassword ? "Password" : "Set a password"}
      description={
        security.hasPassword
          ? "Changing your password signs you out everywhere else."
          : "You sign in with a connected account. Add a password to also sign in with your email."
      }
      action={
        security.passwordExpired ? (
          <Badge variant="destructive" dot>
            Expired
          </Badge>
        ) : security.passwordExpiresAt ? (
          <Badge variant="secondary">Expires {formatDate(security.passwordExpiresAt)}</Badge>
        ) : undefined
      }
    >
      {security.passwordExpired && (
        <Alert variant="warning" title="Your password has expired" className="mb-2">
          An organization you belong to requires a new password every {security.policy.passwordExpiryDays} days.
        </Alert>
      )}
      {security.hasPassword && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <KeyRound className="size-3.5" aria-hidden />
          Last changed <TimeAgo value={security.passwordChangedAt} fallback="when you created your account" />
        </p>
      )}
      <FormBuilder
        schema={schema}
        defaultValues={{ currentPassword: "", newPassword: "", confirmPassword: "" }}
        fields={fields}
        resetKey={resetKey}
        submitLabel={security.hasPassword ? "Update password" : "Set password"}
        onSubmit={async (v) => {
          await changePassword.mutateAsync({ currentPassword: v.currentPassword || undefined, newPassword: v.newPassword });
          setResetKey((k) => k + 1);
        }}
      />
    </SectionCard>
  );
}
