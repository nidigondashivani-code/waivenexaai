import * as React from "react";
import { Save } from "lucide-react";
import { Alert, Button, Card, FormField, Input, Skeleton, Switch, Textarea, toast } from "@wavenexa/ui";
import { ApiError } from "@/services/api/client";
import { formatDate } from "@/shared";
import { useAdminMutations, useAdminSettings } from "@/features/super-admin/services/api";

/** Keys as stored in `platform_settings` (one row per key). */
const DEFAULTS = {
  "general.platform_name": "GAVOX AI",
  "general.support_email": "",
  "general.sales_email": "",
  "general.default_currency": "INR",
  "general.default_timezone": "Asia/Kolkata",
  "access.signups_enabled": true,
  "access.maintenance_mode": false,
  "access.maintenance_message": "",
  "alerts.billing_email": "",
};
type Settings = typeof DEFAULTS;
type Key = keyof Settings;

const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED"];
const TIMEZONES = ["Asia/Kolkata", "UTC", "Europe/London", "America/New_York", "America/Los_Angeles", "Asia/Dubai", "Asia/Singapore"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_KEYS: Key[] = ["general.support_email", "general.sales_email", "alerts.billing_email"];
const select = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

/** The stored value when it has the right type, else the default. */
function merge(stored: Record<string, unknown> | undefined): Settings {
  const out: Record<string, unknown> = { ...DEFAULTS };
  for (const key of Object.keys(DEFAULTS) as Key[]) {
    const value = stored?.[key];
    if (typeof value === typeof DEFAULTS[key]) out[key] = value;
  }
  return out as Settings;
}

export function SettingsAdmin() {
  const settings = useAdminSettings();
  const { updateSettings } = useAdminMutations();
  const saved = React.useMemo(() => merge(settings.data?.settings), [settings.data]);
  const [draft, setDraft] = React.useState<Settings>(saved);
  const [errors, setErrors] = React.useState<Partial<Record<Key, string>>>({});
  React.useEffect(() => setDraft(saved), [saved]);

  const set = <K extends Key>(key: K, value: Settings[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const text = (key: Key) => ({ value: String(draft[key]), onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(key, e.target.value as never) });
  const changed = (Object.keys(DEFAULTS) as Key[]).filter((k) => draft[k] !== saved[k]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: Partial<Record<Key, string>> = {};
    if (!draft["general.platform_name"].trim()) next["general.platform_name"] = "Enter the platform name.";
    for (const key of EMAIL_KEYS) {
      const value = String(draft[key]).trim();
      if (value && !EMAIL.test(value)) next[key] = "Enter a valid email address.";
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    const body = Object.fromEntries(changed.map((k) => [k, typeof draft[k] === "string" ? (draft[k] as string).trim() : draft[k]]));
    updateSettings.mutate(body, {
      onSuccess: () => toast.success("Platform settings saved"),
      onError: (err) => toast.error(err instanceof ApiError ? err.message : "Could not save the settings"),
    });
  };

  if (settings.isLoading) return <Skeleton className="h-96" />;
  if (settings.isError) {
    return (
      <Alert variant="destructive" title="Could not load the platform settings">
        <Button size="sm" variant="outline" className="mt-2" onClick={() => void settings.refetch()}>
          Try again
        </Button>
      </Alert>
    );
  }

  const updatedAt = (settings.data as { updatedAt?: string | null } | undefined)?.updatedAt;

  return (
    <form onSubmit={submit} className="grid gap-5" noValidate>
      <Card className="bg-white p-5">
        <h2 className="text-base font-bold">General</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <FormField label="Platform name" required error={errors["general.platform_name"]}>
            <Input {...text("general.platform_name")} maxLength={60} />
          </FormField>
          <FormField label="Support email" error={errors["general.support_email"]}>
            <Input {...text("general.support_email")} type="email" placeholder="support@example.com" maxLength={120} />
          </FormField>
          <FormField label="Sales email" error={errors["general.sales_email"]}>
            <Input {...text("general.sales_email")} type="email" placeholder="sales@example.com" maxLength={120} />
          </FormField>
          <FormField label="Billing alerts email" description="Where platform billing alerts should be sent." error={errors["alerts.billing_email"]}>
            <Input {...text("alerts.billing_email")} type="email" placeholder="billing@example.com" maxLength={120} />
          </FormField>
          <FormField label="Default currency">
            <select className={select} value={draft["general.default_currency"]} onChange={(e) => set("general.default_currency", e.target.value)}>
              {[...new Set([...CURRENCIES, draft["general.default_currency"]])].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </FormField>
          <FormField label="Default timezone">
            <select className={select} value={draft["general.default_timezone"]} onChange={(e) => set("general.default_timezone", e.target.value)}>
              {[...new Set([...TIMEZONES, draft["general.default_timezone"]])].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </FormField>
        </div>
      </Card>

      <Card className="bg-white p-5">
        <h2 className="text-base font-bold">Access</h2>
        <div className="mt-4 grid gap-4">
          <label className="flex items-center justify-between gap-4 rounded-xl border p-4">
            <span>
              <span className="block text-sm font-semibold">Allow new sign-ups</span>
              <span className="block text-sm text-muted-foreground">New organizations can register and start a free trial.</span>
            </span>
            <Switch checked={draft["access.signups_enabled"]} onCheckedChange={(v) => set("access.signups_enabled", v)} />
          </label>
          <label className="flex items-center justify-between gap-4 rounded-xl border p-4">
            <span>
              <span className="block text-sm font-semibold">Maintenance mode</span>
              <span className="block text-sm text-muted-foreground">Marks the platform as under maintenance.</span>
            </span>
            <Switch checked={draft["access.maintenance_mode"]} onCheckedChange={(v) => set("access.maintenance_mode", v)} />
          </label>
          <FormField label="Maintenance message">
            <Textarea
              value={draft["access.maintenance_message"]}
              onChange={(e) => set("access.maintenance_message", e.target.value)}
              rows={2}
              maxLength={300}
              placeholder="We are performing scheduled maintenance and will be back shortly."
            />
          </FormField>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {updatedAt && <span className="mr-auto text-sm text-muted-foreground">Last saved {formatDate(updatedAt)}</span>}
        <Button type="button" variant="outline" disabled={!changed.length || updateSettings.isPending} onClick={() => { setDraft(saved); setErrors({}); }}>
          Discard changes
        </Button>
        <Button type="submit" leftIcon={<Save />} disabled={!changed.length} loading={updateSettings.isPending}>
          Save settings
        </Button>
      </div>
    </form>
  );
}
