import * as React from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  Skeleton,
  Switch,
  Textarea,
  toast,
} from "@wavenexa/ui";
import { ApiError } from "@/services/api/client";
import { formatDate, formatNumber } from "@/shared";
import { useAdminMutations, useAdminPlans, type AdminPlan, type AdminPlanInput } from "@/features/super-admin/services/api";

const CURRENCIES = ["INR", "USD"];
const FLAGS = [
  { key: "voiceCloningEnabled", label: "Voice Cloning" },
  { key: "whatsappEnabled", label: "WhatsApp Integration" },
  { key: "bulkCallingEnabled", label: "Bulk Calling" },
  { key: "apiAccessEnabled", label: "API Access" },
  { key: "multipleAgentsEnabled", label: "Multiple AI Agents" },
  { key: "automationEnabled", label: "Automations" },
] as const satisfies readonly { key: keyof AdminPlanInput; label: string }[];

const money = (minor: number, currency: string) => {
  try {
    return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", { style: "currency", currency, maximumFractionDigits: minor % 100 ? 2 : 0 }).format(minor / 100);
  } catch {
    return `${currency} ${(minor / 100).toLocaleString()}`;
  }
};
const errorMessage = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);
const select = "h-10 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30";

/** The form keeps what was typed (strings); `toInput` turns it into the plan the API stores. */
interface Draft {
  key: string;
  name: string;
  description: string;
  price: string;
  currency: string;
  billingCycle: "MONTHLY" | "YEARLY";
  trialDays: string;
  monthlyCredits: string;
  maxUsers: string;
  maxAgents: string;
  maxDocuments: string;
  features: string;
  flags: Record<(typeof FLAGS)[number]["key"], boolean>;
  active: boolean;
}

const EMPTY: Draft = {
  key: "",
  name: "",
  description: "",
  price: "",
  currency: "INR",
  billingCycle: "MONTHLY",
  trialDays: "0",
  monthlyCredits: "",
  maxUsers: "",
  maxAgents: "",
  maxDocuments: "",
  features: "",
  flags: { voiceCloningEnabled: false, whatsappEnabled: false, bulkCallingEnabled: false, apiAccessEnabled: false, multipleAgentsEnabled: false, automationEnabled: false },
  active: true,
};

const slug = (name: string) => name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const optional = (n: number | null | undefined) => (n == null ? "" : String(n));

function draftOf(p: AdminPlan): Draft {
  return {
    key: p.key,
    name: p.name,
    description: p.description ?? "",
    price: String(p.price / 100),
    currency: p.currency || "INR",
    billingCycle: p.billingCycle === "YEARLY" ? "YEARLY" : "MONTHLY",
    trialDays: String(p.trialDays ?? 0),
    monthlyCredits: String(p.monthlyCredits ?? 0),
    maxUsers: optional(p.maxUsers),
    maxAgents: optional(p.maxAgents),
    maxDocuments: optional(p.maxDocuments),
    features: (p.features ?? []).join("\n"),
    flags: Object.fromEntries(FLAGS.map((f) => [f.key, !!p[f.key]])) as Draft["flags"],
    active: p.active !== false,
  };
}

/** Checks the form; returns the plan to send, or the first problem to show. Exported for tests. */
export function toPlanInput(d: Draft, creating: boolean): { input: AdminPlanInput } | { error: string } {
  const whole = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v.trim()) : null);
  const limit = (v: string, label: string): number | null | { error: string } => {
    if (!v.trim()) return null;
    const n = whole(v);
    return n === null ? { error: `${label} must be a whole number, or empty for unlimited.` } : n;
  };
  const name = d.name.trim();
  if (name.length < 2) return { error: "Enter a plan name." };
  const key = creating ? d.key.trim() || slug(name) : d.key;
  if (creating && !/^[a-z0-9][a-z0-9-]{1,39}$/.test(key)) return { error: "The plan key needs 2–40 lowercase letters, digits or hyphens." };
  const price = Number(d.price.trim() || "0");
  if (!Number.isFinite(price) || price < 0) return { error: "Enter a price of 0 or more." };
  const credits = whole(d.monthlyCredits || "0");
  if (credits === null) return { error: "Credits must be a whole number." };
  const trialDays = whole(d.trialDays || "0");
  if (trialDays === null || trialDays > 90) return { error: "Trial days must be a whole number up to 90." };
  const maxUsers = limit(d.maxUsers, "Maximum users");
  const maxAgents = limit(d.maxAgents, "Maximum AI agents");
  const maxDocuments = limit(d.maxDocuments, "Knowledge base limit");
  for (const v of [maxUsers, maxAgents, maxDocuments]) if (v && typeof v === "object") return v;
  if (maxUsers === 0) return { error: "Maximum users must be at least 1, or empty for unlimited." };
  return {
    input: {
      key,
      name,
      description: d.description.trim(),
      price: Math.round(price * 100),
      currency: d.currency,
      billingCycle: d.billingCycle,
      trialDays,
      monthlyCredits: credits,
      maxUsers: maxUsers as number | null,
      maxAgents: maxAgents as number | null,
      maxDocuments: maxDocuments as number | null,
      features: d.features.split("\n").map((f) => f.trim()).filter(Boolean),
      ...d.flags,
      active: d.active,
    },
  };
}

/** Subscription plans: the catalog table with create, edit and delete. */
export function PlansAdmin() {
  const plans = useAdminPlans();
  const [editing, setEditing] = React.useState<AdminPlan | "new" | null>(null);
  const [deleting, setDeleting] = React.useState<AdminPlan | null>(null);
  const rows = plans.data?.plans ?? [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">Changes to a plan apply to new subscriptions. Organizations already on it keep their terms until they renew or are moved.</p>
        <Button size="sm" leftIcon={<Plus />} onClick={() => setEditing("new")}>
          Create plan
        </Button>
      </div>
      {plans.error ? (
        <Alert variant="destructive" title="Couldn't load plans">{errorMessage(plans.error, "Refresh to try again.")}</Alert>
      ) : plans.isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : (
        <Card className="overflow-x-auto overscroll-x-contain bg-white p-4">
          <table className="w-full min-w-[60rem] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-4">Plan Name</th>
                <th className="py-2 pr-4">Price</th>
                <th className="py-2 pr-4">Credits</th>
                <th className="py-2 pr-4">Features</th>
                <th className="py-2 pr-4">Active Subscribers</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 pr-4">Created Date</th>
                <th className="py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((p) => {
                const enabled = FLAGS.filter((f) => p[f.key]).map((f) => f.label);
                return (
                  <tr key={p.id ?? p.key} className="align-top hover:bg-slate-50">
                    <td className="py-2.5 pr-4">
                      <p className="font-semibold">{p.name}</p>
                      <p className="font-mono text-xs text-slate-500">{p.key}</p>
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums">
                      {p.customPricing ? "Custom" : money(p.price, p.currency || "INR")}
                      {!p.customPricing && p.price > 0 && <span className="text-xs text-slate-500"> / {p.billingCycle === "YEARLY" ? "year" : "month"}</span>}
                      {p.trialDays > 0 && <p className="text-xs text-slate-500">{p.trialDays}-day trial</p>}
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums">{formatNumber(p.monthlyCredits ?? 0)}</td>
                    <td className="max-w-xs py-2.5 pr-4">
                      <p className="text-xs text-slate-600">
                        {p.maxUsers == null ? "Unlimited" : formatNumber(p.maxUsers)} users · {p.maxAgents == null ? "Unlimited" : formatNumber(p.maxAgents)} agents ·{" "}
                        {p.maxDocuments == null ? "Unlimited" : formatNumber(p.maxDocuments)} documents
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {enabled.length ? enabled.map((label) => <Badge key={label} variant="soft" size="sm">{label}</Badge>) : <span className="text-xs text-slate-400">No add-on features</span>}
                      </div>
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums">{formatNumber(p.activeSubscribers ?? 0)}</td>
                    <td className="py-2.5 pr-4"><Badge variant={p.active !== false ? "success" : "secondary"}>{p.active !== false ? "Active" : "Inactive"}</Badge></td>
                    <td className="py-2.5 pr-4 text-slate-500">{p.createdAt ? formatDate(p.createdAt) : "—"}</td>
                    <td className="py-2.5">
                      <div className="flex gap-2">
                        <Button size="sm" variant="outline" leftIcon={<Pencil />} onClick={() => setEditing(p)}>
                          Edit
                        </Button>
                        <Button size="sm" variant="outline" className="text-destructive" leftIcon={<Trash2 />} onClick={() => setDeleting(p)}>
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">No plans yet. Create the first one.</td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}
      {editing && <PlanDialog plan={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && <DeletePlanDialog plan={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
}

function PlanDialog({ plan, onClose }: { plan: AdminPlan | null; onClose: () => void }) {
  const creating = !plan;
  const { createPlan, savePlan } = useAdminMutations();
  const [d, setD] = React.useState<Draft>(() => (plan ? draftOf(plan) : EMPTY));
  const [error, setError] = React.useState<string | null>(null);
  const pending = createPlan.isPending || savePlan.isPending;
  const set = (patch: Partial<Draft>) => setD((prev) => ({ ...prev, ...patch }));
  const text = (field: keyof Draft) => ({ value: d[field] as string, onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ [field]: e.target.value }) });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = toPlanInput(d, creating);
    if ("error" in result) return setError(result.error);
    setError(null);
    try {
      if (plan) await savePlan.mutateAsync({ id: plan.id ?? plan.key, plan: result.input });
      else await createPlan.mutateAsync(result.input);
      toast.success(plan ? `${result.input.name} saved` : `${result.input.name} created`);
      onClose();
    } catch (err) {
      setError(errorMessage(err, "The plan could not be saved. Please try again."));
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg" className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{plan ? `Edit ${plan.name}` : "Create plan"}</DialogTitle>
          <DialogDescription>
            {plan
              ? "Price, credits, features and limits apply to new subscriptions. Existing subscribers are not changed."
              : "The plan is offered on the pricing page and in billing once it is active."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Plan Name" required>
              <Input {...text("name")} maxLength={60} autoFocus />
            </FormField>
            <FormField label="Plan key" description={creating ? "Permanent identifier. Left empty, it is made from the name." : "Cannot be changed."}>
              <Input {...text("key")} disabled={!creating} placeholder={slug(d.name) || "starter"} maxLength={40} />
            </FormField>
          </div>
          <FormField label="Description">
            <Textarea value={d.description} onChange={(e) => set({ description: e.target.value })} rows={2} maxLength={500} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label="Price" description="Per billing cycle, in the plan's currency.">
              <Input {...text("price")} type="number" min={0} step="0.01" inputMode="decimal" placeholder="0" />
            </FormField>
            <FormField label="Currency">
              <select className={select} value={d.currency} onChange={(e) => set({ currency: e.target.value })}>
                {[...new Set([...CURRENCIES, d.currency])].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Billing Cycle">
              <select className={select} value={d.billingCycle} onChange={(e) => set({ billingCycle: e.target.value === "YEARLY" ? "YEARLY" : "MONTHLY" })}>
                <option value="MONTHLY">Monthly</option>
                <option value="YEARLY">Yearly</option>
              </select>
            </FormField>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Trial Days" description="Optional. 0 for no trial.">
              <Input {...text("trialDays")} type="number" min={0} max={90} step={1} inputMode="numeric" />
            </FormField>
            <FormField label="Credits" description="AI credits allocated each cycle.">
              <Input {...text("monthlyCredits")} type="number" min={0} step={1} inputMode="numeric" placeholder="0" />
            </FormField>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label="Maximum Users" description="Empty for unlimited.">
              <Input {...text("maxUsers")} type="number" min={1} step={1} inputMode="numeric" placeholder="Unlimited" />
            </FormField>
            <FormField label="Maximum AI Agents" description="Empty for unlimited.">
              <Input {...text("maxAgents")} type="number" min={0} step={1} inputMode="numeric" placeholder="Unlimited" />
            </FormField>
            <FormField label="Knowledge Base Limit" description="Documents. Empty for unlimited.">
              <Input {...text("maxDocuments")} type="number" min={0} step={1} inputMode="numeric" placeholder="Unlimited" />
            </FormField>
          </div>
          <fieldset className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
            <legend className="px-1 text-sm font-semibold">Features</legend>
            {FLAGS.map((f) => (
              <label key={f.key} className="flex items-center justify-between gap-3 text-sm">
                {f.label}
                <Switch size="sm" checked={d.flags[f.key]} onCheckedChange={(v) => set({ flags: { ...d.flags, [f.key]: v } })} />
              </label>
            ))}
          </fieldset>
          <FormField label="Feature list" description="Shown to customers on the plan card. One per line.">
            <Textarea value={d.features} onChange={(e) => set({ features: e.target.value })} rows={4} />
          </FormField>
          <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 text-sm">
            <span>
              <span className="font-semibold">Active</span>
              <span className="block text-xs text-slate-500">Inactive plans are hidden from pricing and cannot be bought.</span>
            </span>
            <Switch checked={d.active} onCheckedChange={(v) => set({ active: v })} />
          </label>
          {error && <Alert variant="destructive" title={error} />}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" loading={pending}>
              {plan ? "Save changes" : "Create plan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Confirms a delete. The server refuses (409) while organizations are on the plan; its message is shown here. */
function DeletePlanDialog({ plan, onClose }: { plan: AdminPlan; onClose: () => void }) {
  const { deletePlan } = useAdminMutations();
  const [error, setError] = React.useState<string | null>(null);
  const confirm = async () => {
    setError(null);
    try {
      await deletePlan.mutateAsync(plan.id ?? plan.key);
      toast.success(`${plan.name} deleted`);
      onClose();
    } catch (err) {
      setError(errorMessage(err, "The plan could not be deleted. Please try again."));
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !deletePlan.isPending && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Delete the {plan.name} plan?</DialogTitle>
          <DialogDescription>
            The plan is removed from the catalog. Past invoices and payments keep its name. A plan with active subscribers cannot be deleted: deactivate it instead.
          </DialogDescription>
        </DialogHeader>
        {error && <Alert variant="destructive" title={error} />}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={deletePlan.isPending}>
            {error ? "Close" : "Cancel"}
          </Button>
          <Button variant="destructive" loading={deletePlan.isPending} onClick={confirm}>
            Delete plan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
