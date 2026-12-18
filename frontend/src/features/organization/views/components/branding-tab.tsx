import * as React from "react";
import { Button, FormField, Input, Textarea, cn } from "@wavenexa/ui";
import { ImageUp, Trash2 } from "lucide-react";
import { ErrorState, PageSkeleton, SectionCard, useCan, useConfirm, useOrg } from "@/shared";
import { useBranding, useOrganizationMutations } from "@/features/organization/services/api";
import { brandingSchema, type BrandingInput } from "@/features/organization/models/schemas";
import type { Branding, BrandingAsset } from "@/features/organization/models/types";

const MAX_BYTES = 512 * 1024;
const ACCEPT = "image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/x-icon,.ico,.svg";

const ASSETS: { variant: BrandingAsset; field: "logoUrl" | "logoDarkUrl" | "faviconUrl"; label: string; hint: string; dark?: boolean }[] = [
  { variant: "logo", field: "logoUrl", label: "Logo", hint: "Shown on light backgrounds" },
  { variant: "logoDark", field: "logoDarkUrl", label: "Logo for dark backgrounds", hint: "Optional", dark: true },
  { variant: "favicon", field: "faviconUrl", label: "Favicon", hint: "Square, 64×64 or larger" },
];

function AssetTile({ branding, asset, canEdit }: { branding: Branding; asset: (typeof ASSETS)[number]; canEdit: boolean }) {
  const { uploadAsset, removeAsset } = useOrganizationMutations();
  const confirm = useConfirm();
  const input = React.useRef<HTMLInputElement>(null);
  const [error, setError] = React.useState<string | null>(null);
  const url = branding[asset.field];
  const busy = (uploadAsset.isPending && uploadAsset.variables?.variant === asset.variant) || (removeAsset.isPending && removeAsset.variables === asset.variant);

  const pick = (file: File | undefined) => {
    setError(null);
    if (!file) return;
    if (file.size > MAX_BYTES) return setError("Images must be 512 KB or smaller.");
    uploadAsset.mutate({ file, variant: asset.variant }, { onError: (e) => setError(e.message) });
  };

  return (
    <div className="grid gap-2">
      <p className="text-sm font-semibold">{asset.label}</p>
      <div
        className={cn(
          "grid h-28 place-items-center rounded-xl border border-dashed border-border p-3",
          asset.dark ? "bg-ink-900" : "bg-muted/30",
        )}
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={`${asset.label} preview`} className={cn("max-h-full max-w-full object-contain", asset.variant === "favicon" && "size-12")} />
        ) : (
          <span className={cn("text-xs", asset.dark ? "text-white/60" : "text-muted-foreground")}>No image</span>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{asset.hint} · PNG, JPEG, WebP, SVG or ICO up to 512 KB</p>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      {canEdit && (
        <div className="flex gap-2">
          <input ref={input} type="file" hidden accept={ACCEPT} onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ""))} aria-label={`Upload ${asset.label}`} />
          <Button size="sm" variant="outline" leftIcon={<ImageUp />} loading={busy && uploadAsset.isPending} onClick={() => input.current?.click()}>
            {url ? "Replace" : "Upload"}
          </Button>
          {url && (
            <Button
              size="sm"
              variant="ghost"
              leftIcon={<Trash2 />}
              loading={busy && removeAsset.isPending}
              onClick={() => confirm({ title: `Remove the ${asset.label.toLowerCase()}?`, confirmLabel: "Remove", destructive: true, onConfirm: () => removeAsset.mutateAsync(asset.variant) })}
            >
              Remove
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function ColorField({ label, value, onChange, disabled, error }: { label: string; value: string; onChange: (v: string) => void; disabled: boolean; error?: string }) {
  const id = React.useId();
  return (
    <FormField label={label} htmlFor={id} error={error}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="size-10 shrink-0 cursor-pointer rounded-lg border border-input bg-surface p-1 disabled:cursor-not-allowed"
        />
        <Input id={id} value={value} disabled={disabled} maxLength={7} className="font-mono uppercase" onChange={(e) => onChange(e.target.value)} aria-invalid={!!error || undefined} />
      </div>
    </FormField>
  );
}

/** Mock product chrome painted with the draft colours, so changes are visible before saving. */
function LivePreview({ draft, branding, orgName }: { draft: BrandingInput; branding: Branding; orgName: string }) {
  const valid = (c: string, fallback: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : fallback);
  const primary = valid(draft.primaryColor, branding.primaryColor);
  const secondary = valid(draft.secondaryColor, branding.secondaryColor);
  const accent = valid(draft.accentColor, branding.accentColor);
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm" style={{ fontFamily: draft.fontFamily || undefined }} aria-label="Branding preview">
      <div className="flex items-center gap-2 px-4 py-3 text-white" style={{ background: primary }}>
        {branding.logoDarkUrl || branding.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={(branding.logoDarkUrl ?? branding.logoUrl)!} alt="" className="h-6 max-w-28 object-contain" />
        ) : (
          <span className="grid size-6 place-items-center rounded-md bg-white/20 text-xs font-bold">{orgName.charAt(0)}</span>
        )}
        <span className="truncate text-sm font-semibold">{orgName}</span>
      </div>
      <div className="grid gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full px-2 py-0.5 text-xs font-semibold text-white" style={{ background: secondary }}>
            New
          </span>
          <span className="rounded-full px-2 py-0.5 text-xs font-semibold" style={{ background: `${accent}22`, color: accent }}>
            Priority
          </span>
        </div>
        <p className="text-sm font-semibold">Welcome to {orgName}</p>
        <div className="h-2 overflow-hidden rounded-full bg-muted">
          <div className="h-full w-2/3 rounded-full" style={{ background: `linear-gradient(90deg, ${primary}, ${secondary})` }} />
        </div>
        <div className="flex gap-2">
          <span className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white" style={{ background: primary }}>
            Primary action
          </span>
          <span className="rounded-lg border px-3 py-1.5 text-xs font-semibold" style={{ borderColor: secondary, color: secondary }}>
            Secondary
          </span>
        </div>
        {draft.emailFooter && <p className="border-t border-border pt-2 text-2xs text-muted-foreground">{draft.emailFooter}</p>}
      </div>
    </div>
  );
}

function BrandingForm({ branding, canEdit }: { branding: Branding; canEdit: boolean }) {
  const { updateBranding } = useOrganizationMutations();
  const { organization } = useOrg();
  const initial = React.useMemo<BrandingInput>(
    () => ({
      primaryColor: branding.primaryColor,
      secondaryColor: branding.secondaryColor,
      accentColor: branding.accentColor,
      fontFamily: branding.fontFamily ?? "",
      emailFooter: branding.emailFooter ?? "",
    }),
    [branding],
  );
  const [draft, setDraft] = React.useState(initial);
  const [errors, setErrors] = React.useState<Partial<Record<keyof BrandingInput, string>>>({});
  React.useEffect(() => setDraft(initial), [initial]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const set = (k: keyof BrandingInput) => (v: string) => setDraft((d) => ({ ...d, [k]: v }));

  const save = () => {
    const parsed = brandingSchema.safeParse(draft);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path[0], i.message])));
      return;
    }
    setErrors({});
    updateBranding.mutate(parsed.data);
  };

  return (
    <SectionCard
      title="Colours & typography"
      description="Applied to emails, invitation pages and customer-facing experiences."
      footer={
        canEdit && (
          <>
            <Button variant="ghost" disabled={!dirty} onClick={() => (setDraft(initial), setErrors({}))}>
              Reset
            </Button>
            <Button disabled={!dirty} loading={updateBranding.isPending} onClick={save}>
              Save branding
            </Button>
          </>
        )
      }
    >
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="grid gap-4 sm:grid-cols-3">
          <ColorField label="Primary" value={draft.primaryColor} onChange={set("primaryColor")} disabled={!canEdit} error={errors.primaryColor} />
          <ColorField label="Secondary" value={draft.secondaryColor} onChange={set("secondaryColor")} disabled={!canEdit} error={errors.secondaryColor} />
          <ColorField label="Accent" value={draft.accentColor} onChange={set("accentColor")} disabled={!canEdit} error={errors.accentColor} />
          <FormField label="Font family" htmlFor="brand-font" error={errors.fontFamily} description="A web-safe or Google font name, e.g. Inter." className="sm:col-span-3">
            <Input id="brand-font" value={draft.fontFamily ?? ""} disabled={!canEdit} placeholder="Inter" onChange={(e) => set("fontFamily")(e.target.value)} />
          </FormField>
          <FormField label="Email footer" htmlFor="brand-footer" error={errors.emailFooter} className="sm:col-span-3">
            <Textarea id="brand-footer" rows={3} value={draft.emailFooter ?? ""} disabled={!canEdit} placeholder="Acme Corp · 12 MG Road, Bengaluru" onChange={(e) => set("emailFooter")(e.target.value)} />
          </FormField>
        </div>
        <div className="grid content-start gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Live preview</p>
          <LivePreview draft={draft} branding={branding} orgName={organization.name} />
        </div>
      </div>
    </SectionCard>
  );
}

export function BrandingTab() {
  const { data, isLoading, error, refetch } = useBranding();
  const canEdit = useCan("org:update");
  if (isLoading) return <PageSkeleton cards={2} />;
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />;
  return (
    <div className="grid gap-6">
      <SectionCard title="Logos" description="Upload your logo and favicon. They are stored with your organization's branding.">
        <div className="grid gap-6 sm:grid-cols-3">
          {ASSETS.map((a) => (
            <AssetTile key={a.variant} branding={data} asset={a} canEdit={canEdit} />
          ))}
        </div>
      </SectionCard>
      <BrandingForm branding={data} canEdit={canEdit} />
    </div>
  );
}
