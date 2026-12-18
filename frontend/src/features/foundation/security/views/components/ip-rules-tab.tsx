import * as React from "react";
import { z } from "zod";
import { Alert, Badge, Button } from "@wavenexa/ui";
import { Ban, Plus, Trash2 } from "lucide-react";
import {
  DataTable,
  FormBuilder,
  FormDialog,
  SectionCard,
  TimeAgo,
  UserCell,
  TagInput,
  formatDateTime,
  useCan,
  useConfirm,
  type DataTableColumn,
} from "@/shared";
import { useBlockedIps, useSecurityMutations } from "@/features/foundation/security/services/api";
import type { BlockedIp, SecuritySettings } from "@/features/foundation/security/models/types";

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const IPV6 = /^[0-9a-f:]+$/i;

/** Client-side check of an IP or CIDR; the API canonicalises and re-validates. */
export function cidrError(entry: string): string | null {
  const [ip, prefix, extra] = entry.split("/");
  if (extra !== undefined || !ip) return `${entry} is not a valid IP address or CIDR range`;
  const v4 = IPV4.test(ip);
  const v6 = !v4 && ip.includes(":") && IPV6.test(ip);
  if (!v4 && !v6) return `${entry} is not a valid IP address or CIDR range`;
  if (prefix !== undefined) {
    const n = Number(prefix);
    if (!/^\d{1,3}$/.test(prefix) || n > (v4 ? 32 : 128)) return `/${prefix} is not a valid prefix length`;
  }
  return null;
}

const allowSchema = z.object({ ipAllowlist: z.array(z.string()).max(200, "Add at most 200 entries") });

function AllowlistCard({ settings }: { settings: SecuritySettings }) {
  const canManage = useCan("security:manage");
  const { updateIpAllowlist } = useSecurityMutations();
  const currentIp = settings.currentIp ?? null;
  return (
    <SectionCard
      title="IP allowlist"
      description="When the list has entries, the organization can only be used from these addresses. Leave empty to allow every address."
    >
      {currentIp && (
        <Alert variant="info" title="Your current address">
          The API sees your requests coming from <span className="font-mono font-semibold">{currentIp}</span>. Saving an allowlist that
          leaves it out is refused so you cannot lock yourself out.
        </Alert>
      )}
      <FormBuilder
        schema={allowSchema}
        resetKey={settings.updatedAt}
        defaultValues={{ ipAllowlist: settings.ipAllowlist }}
        hideFooter={!canManage}
        submitLabel="Save allowlist"
        fields={[
          {
            name: "ipAllowlist",
            label: "Allowed addresses",
            type: "custom",
            description: "Single addresses (203.0.113.7) or CIDR ranges (203.0.113.0/24, 2001:db8::/32).",
            render: ({ value, onChange, id, invalid }) => (
              <AllowlistInput id={id} invalid={invalid} value={(value as string[]) ?? []} onChange={onChange} currentIp={currentIp} disabled={!canManage} />
            ),
          },
        ]}
        onSubmit={(v) => updateIpAllowlist.mutateAsync(v.ipAllowlist)}
      />
    </SectionCard>
  );
}

function AllowlistInput({
  id,
  invalid,
  value,
  onChange,
  currentIp,
  disabled,
}: {
  id: string;
  invalid: boolean;
  value: string[];
  onChange: (v: unknown) => void;
  currentIp: string | null;
  disabled: boolean;
}) {
  if (disabled) {
    return value.length ? (
      <div className="flex flex-wrap gap-1.5">
        {value.map((v) => (
          <Badge key={v} variant="secondary" className="font-mono">
            {v}
          </Badge>
        ))}
      </div>
    ) : (
      <p className="text-sm text-muted-foreground">Every address is allowed.</p>
    );
  }
  return (
    <div className="grid gap-2">
      <TagInputField id={id} invalid={invalid} value={value} onChange={onChange} />
      {currentIp && !value.includes(currentIp) && (
        <Button type="button" variant="outline" size="sm" className="w-fit" leftIcon={<Plus />} onClick={() => onChange([...value, currentIp])}>
          Add my address ({currentIp})
        </Button>
      )}
    </div>
  );
}

function TagInputField({ id, invalid, value, onChange }: { id: string; invalid: boolean; value: string[]; onChange: (v: unknown) => void }) {
  return <TagInput id={id} aria-invalid={invalid || undefined} value={value} onChange={onChange} placeholder="203.0.113.0/24" validate={cidrError} max={200} />;
}

const blockSchema = z.object({
  cidr: z
    .string()
    .trim()
    .min(1, "Enter an IP address or range")
    .refine((v) => cidrError(v) === null, { message: "Enter a valid IP address or CIDR range" }),
  reason: z.string().trim().max(200, "Keep the reason under 200 characters"),
  expiresAt: z
    .string()
    .refine((v) => !v || new Date(v).getTime() > Date.now(), { message: "Pick a time in the future" }),
});

function BlockedIpsCard() {
  const canManage = useCan("security:manage");
  const confirm = useConfirm();
  const [open, setOpen] = React.useState(false);
  const { data, isLoading, error, refetch } = useBlockedIps();
  const { blockIp, unblockIp } = useSecurityMutations();

  const columns: DataTableColumn<BlockedIp>[] = [
    {
      id: "cidr",
      header: "Address",
      cell: (b) => (
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm font-semibold">{b.cidr}</span>
          {!b.active && (
            <Badge variant="secondary" size="sm">
              Expired
            </Badge>
          )}
        </div>
      ),
    },
    { id: "reason", header: "Reason", cell: (b) => <span className="text-sm">{b.reason || "—"}</span>, hideOnMobile: true },
    {
      id: "expiresAt",
      header: "Expires",
      cell: (b) => (b.expiresAt ? <span className="text-sm">{formatDateTime(b.expiresAt)}</span> : <span className="text-sm text-muted-foreground">Never</span>),
    },
    { id: "createdBy", header: "Blocked by", cell: (b) => <UserCell user={b.createdBy} subtitle={<TimeAgo value={b.createdAt} />} />, hideOnMobile: true },
  ];

  return (
    <SectionCard
      title="Blocked addresses"
      description="Requests from these addresses are refused for this organization, even when they are on the allowlist."
      action={
        canManage && (
          <Button size="sm" leftIcon={<Ban />} onClick={() => setOpen(true)}>
            Block address
          </Button>
        )
      }
    >
      <DataTable
        label="Blocked addresses"
        columns={columns}
        rows={data?.items}
        getRowId={(b) => b.id}
        loading={isLoading}
        error={error}
        onRetry={() => refetch()}
        rowActions={
          canManage
            ? [
                {
                  label: "Unblock",
                  icon: <Trash2 />,
                  destructive: true,
                  onSelect: (b) =>
                    confirm({
                      title: `Unblock ${b.cidr}?`,
                      description: "Requests from this address will be allowed again (subject to the allowlist).",
                      confirmLabel: "Unblock",
                      destructive: true,
                      onConfirm: () => unblockIp.mutateAsync(b),
                    }),
                },
              ]
            : undefined
        }
        emptyState={<p className="p-8 text-center text-sm text-muted-foreground">No addresses are blocked.</p>}
      />
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="Block an address"
        description="Block a single IP or a CIDR range. You cannot block the address you are using."
        submitLabel="Block"
        schema={blockSchema}
        defaultValues={{ cidr: "", reason: "", expiresAt: "" }}
        fields={[
          { name: "cidr", label: "IP address or range", type: "text", placeholder: "198.51.100.23 or 198.51.100.0/24", required: true },
          { name: "reason", label: "Reason", type: "text", placeholder: "Repeated failed sign-ins" },
          { name: "expiresAt", label: "Expires", type: "datetime", description: "Leave empty to block until you remove it." },
        ]}
        onSubmit={(v) =>
          blockIp.mutateAsync({
            cidr: v.cidr,
            reason: v.reason || null,
            expiresAt: v.expiresAt ? new Date(v.expiresAt).toISOString() : null,
          })
        }
      />
    </SectionCard>
  );
}

/** IP allowlist and blocked addresses. */
export function IpRulesTab({ settings }: { settings: SecuritySettings }) {
  return (
    <div className="grid gap-6">
      <AllowlistCard settings={settings} />
      <BlockedIpsCard />
    </div>
  );
}
