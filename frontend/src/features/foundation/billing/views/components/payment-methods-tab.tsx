import * as React from "react";
import { z } from "zod";
import { Alert, Badge, Button, Card, EmptyState, Skeleton } from "@wavenexa/ui";
import { Building2, CreditCard, Plus, Smartphone, Star, Trash2 } from "lucide-react";
import { ErrorState, FormDialog, SectionCard, useCan, useConfirm } from "@/shared";
import { useBillingMutations, useBillingOverview, usePaymentMethods } from "@/features/foundation/billing/services/api";
import type { PaymentMethod, PaymentMethodType } from "@/features/foundation/billing/models/types";

const TYPE_ICON: Record<PaymentMethodType, React.ComponentType<{ className?: string }>> = { card: CreditCard, upi: Smartphone, bank_account: Building2 };
const PROVIDER_LABEL: Record<string, string> = { manual: "your payment processor", stripe: "Stripe", razorpay: "Razorpay" };

const thisYear = new Date().getFullYear();
const schema = z
  .object({
    type: z.enum(["card", "upi", "bank_account"]),
    providerRef: z
      .string()
      .trim()
      .min(3, "Enter the token or reference")
      .max(255)
      .regex(/^[A-Za-z0-9_\-.:@]+$/, "Use the token exactly as the gateway returned it"),
    holderName: z.string().trim().max(120),
    brand: z.string().trim().max(40),
    last4: z.string().trim(),
    expMonth: z.number().int().min(1, "1–12").max(12, "1–12").nullable(),
    expYear: z.number().int().min(thisYear, `${thisYear} or later`).max(2100).nullable(),
    makeDefault: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.last4 && !/^\d{4}$/.test(v.last4)) ctx.addIssue({ code: "custom", path: ["last4"], message: "Enter the last 4 digits" });
    if (v.type !== "card") return;
    if (!v.last4) ctx.addIssue({ code: "custom", path: ["last4"], message: "Cards need the last 4 digits" });
    if (v.expMonth === null) ctx.addIssue({ code: "custom", path: ["expMonth"], message: "Enter the expiry month" });
    if (v.expYear === null) ctx.addIssue({ code: "custom", path: ["expYear"], message: "Enter the expiry year" });
    const now = new Date();
    if (v.expYear === now.getFullYear() && v.expMonth !== null && v.expMonth < now.getMonth() + 1) {
      ctx.addIssue({ code: "custom", path: ["expMonth"], message: "This card has expired" });
    }
  });
type Values = z.input<typeof schema>;

function MethodRow({ m, canManage }: { m: PaymentMethod; canManage: boolean }) {
  const confirm = useConfirm();
  const { setDefaultPaymentMethod, removePaymentMethod } = useBillingMutations();
  const Icon = TYPE_ICON[m.type] ?? CreditCard;
  return (
    <Card padding="sm" className="flex-row items-center gap-3">
      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted">
        <Icon className="size-5 text-muted-foreground" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{m.label}</span>
          {m.isDefault && <Badge variant="soft">Default</Badge>}
          {m.expired && <Badge variant="destructive">Expired</Badge>}
        </div>
        <p className="text-xs text-muted-foreground">
          {m.holderName ? `${m.holderName} · ` : ""}
          {m.expMonth && m.expYear ? `Expires ${String(m.expMonth).padStart(2, "0")}/${m.expYear}` : m.type === "upi" ? "UPI" : m.type === "bank_account" ? "Bank account" : "Card"}
        </p>
      </div>
      {canManage && (
        <div className="flex gap-1">
          {!m.isDefault && (
            <Button variant="ghost" size="sm" leftIcon={<Star />} loading={setDefaultPaymentMethod.isPending && setDefaultPaymentMethod.variables?.id === m.id} onClick={() => setDefaultPaymentMethod.mutate(m)}>
              Make default
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Remove ${m.label}`}
            onClick={() =>
              confirm({
                title: `Remove ${m.label}?`,
                description: m.isDefault ? "Another saved method becomes the default." : "It will no longer be available for payments.",
                confirmLabel: "Remove",
                destructive: true,
                onConfirm: () => removePaymentMethod.mutateAsync(m),
              })
            }
          >
            <Trash2 />
          </Button>
        </div>
      )}
    </Card>
  );
}

/** Saved, tokenised payment methods (no card numbers are ever entered here). */
export function PaymentMethodsTab() {
  const { data, isLoading, error, refetch } = usePaymentMethods();
  const overview = useBillingOverview();
  const canManage = useCan("billing:manage");
  const { addPaymentMethod } = useBillingMutations();
  const [open, setOpen] = React.useState(false);
  const provider = PROVIDER_LABEL[overview.data?.provider.name ?? "manual"] ?? "your payment processor";

  return (
    <SectionCard
      title="Payment methods"
      description="Cards, UPI and bank mandates saved for this organization. Only a token and display details are stored."
      action={
        canManage && (
          <Button size="sm" leftIcon={<Plus />} onClick={() => setOpen(true)}>
            Add method
          </Button>
        )
      }
    >
      {isLoading ? (
        <div className="grid gap-3">
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
        </div>
      ) : error || !data ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : data.items.length === 0 ? (
        <EmptyState icon={<CreditCard />} title="No payment methods" description="Add one so invoices can be settled against it." />
      ) : (
        <div className="grid gap-3">
          {data.items.map((m) => (
            <MethodRow key={m.id} m={m} canManage={canManage} />
          ))}
        </div>
      )}
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="Add a payment method"
        description={`Save a method you have already set up with ${provider}.`}
        intro={
          <Alert variant="info" title="Never enter a full card number">
            Paste the token or mandate reference {provider} gave you (for example pm_… or token_…), plus the details shown on statements.
          </Alert>
        }
        submitLabel="Save method"
        schema={schema}
        columns={2}
        defaultValues={{ type: "card", providerRef: "", holderName: "", brand: "", last4: "", expMonth: null, expYear: null, makeDefault: false }}
        fields={[
          {
            name: "type",
            label: "Type",
            type: "select",
            options: [
              { value: "card", label: "Card" },
              { value: "upi", label: "UPI" },
              { value: "bank_account", label: "Bank account" },
            ],
          },
          { name: "providerRef", label: "Gateway token or reference", type: "text", required: true, autoComplete: "off" },
          { name: "holderName", label: "Name on account", type: "text", wide: true },
          { name: "brand", label: "Brand / bank", type: "text", placeholder: "visa, mastercard, hdfc…" },
          { name: "last4", label: "Last 4 digits", type: "text", placeholder: "4242" },
          { name: "expMonth", label: "Expiry month", type: "number", min: 1, max: 12, hidden: (v: Values) => v.type !== "card" },
          { name: "expYear", label: "Expiry year", type: "number", min: thisYear, max: 2100, hidden: (v: Values) => v.type !== "card" },
          { name: "makeDefault", label: "Make this the default", type: "switch", wide: true },
        ]}
        onSubmit={(v) =>
          addPaymentMethod.mutateAsync({
            type: v.type,
            providerRef: v.providerRef,
            holderName: v.holderName || undefined,
            brand: v.brand || undefined,
            last4: v.last4 || undefined,
            expMonth: v.type === "card" ? (v.expMonth ?? undefined) : undefined,
            expYear: v.type === "card" ? (v.expYear ?? undefined) : undefined,
            makeDefault: v.makeDefault,
          })
        }
      />
    </SectionCard>
  );
}
