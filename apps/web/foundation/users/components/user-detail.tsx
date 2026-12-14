"use client";

import * as React from "react";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Skeleton,
} from "@wavenexa/ui-components";
import { KeyRound, MailPlus, Pencil, ShieldCheck, Trash2, UserCheck, UserX, Users, XCircle } from "lucide-react";
import { ErrorState, KeyValue, MultiSelect, StatusBadge, TimeAgo, formatDate, formatDateTime, useCan, useConfirm, useOrg } from "../../shared";
import { ROLE_LABELS, type SystemRole } from "../../shared/types";
import { useAuth } from "@/lib/auth/auth-provider";
import { useUser, useUserFilterOptions, useUserMutations } from "../api";
import { ROLE_BADGE, canManageRole, grantableRoles } from "../roles";
import type { Member, MemberDetail } from "../types";

function Section({ title, icon, children, action }: { title: string; icon: React.ReactNode; children: React.ReactNode; action?: React.ReactNode }) {
  const id = React.useId();
  return (
    <section aria-labelledby={id} className="grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 id={id} className="flex items-center gap-2 text-sm font-semibold [&_svg]:size-4 [&_svg]:text-muted-foreground">
          {icon} {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Editable multi-select that saves explicitly (Reset / Save appear once changed). */
function ListEditor({
  label,
  current,
  options,
  saving,
  onSave,
  placeholder,
}: {
  label: string;
  current: string[];
  options: { value: string; label: string }[];
  saving: boolean;
  onSave: (ids: string[]) => Promise<unknown>;
  placeholder: string;
}) {
  const [draft, setDraft] = React.useState<string[] | null>(null);
  const key = current.join(",");
  React.useEffect(() => setDraft(null), [key]);
  return (
    <div className="grid gap-2">
      <MultiSelect aria-describedby={undefined} value={draft ?? current} onChange={setDraft} options={options} placeholder={placeholder} emptyText="Nothing to choose yet" />
      {draft !== null && (
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setDraft(null)}>
            Reset
          </Button>
          <Button size="sm" loading={saving} onClick={() => onSave(draft).then(() => setDraft(null), () => undefined)} aria-label={`Save ${label}`}>
            Save
          </Button>
        </div>
      )}
    </div>
  );
}

/** Member detail drawer (`?id=`): profile, role, custom roles, teams, workspaces, permissions and actions. */
export function UserDetailSheet({ id, onClose, onEdit }: { id: string | null; onClose: () => void; onEdit: (m: Member) => void }) {
  const { data, isLoading, error, refetch } = useUser(id);
  const { role: myRole, organization } = useOrg();
  const { user: me } = useAuth();
  const m = useUserMutations();
  const confirm = useConfirm();
  const options = useUserFilterOptions();
  const canUpdate = useCan("member:update");
  const canRole = useCan("member:update-role");
  const canInvite = useCan("member:invite");
  const canRemove = useCan("member:remove");

  const manageable = !!data && canManageRole(myRole, data.role);
  const isSelf = !!data && data.id === me?.id;

  const changeRole = (d: MemberDetail, next: SystemRole) =>
    confirm({
      title: `Make ${d.name} ${ROLE_LABELS[next]}?`,
      description:
        next === "OWNER"
          ? `Owners have full control of ${organization.name}, including billing and deleting it.`
          : `Their permissions change immediately from ${ROLE_LABELS[d.role]} to ${ROLE_LABELS[next]}.`,
      confirmLabel: "Change role",
      onConfirm: () => m.changeRole.mutateAsync({ id: d.id, role: next }),
    });

  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-xl">
        <SheetHeader className="border-b border-border">
          <SheetTitle className="sr-only">{data?.name ?? "User"}</SheetTitle>
          <SheetDescription className="sr-only">Member details</SheetDescription>
          {data ? (
            <div className="flex items-center gap-3">
              <Avatar name={data.name} src={data.avatarUrl ?? undefined} size="lg" />
              <div className="min-w-0">
                <p className="truncate text-lg font-bold">{data.name}</p>
                <p className="truncate text-sm text-muted-foreground">{data.email}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <StatusBadge status={data.status} />
                  <Badge variant={ROLE_BADGE[data.role]} size="sm">
                    {data.roleName}
                  </Badge>
                  {data.customRoles.map((r) => (
                    <Badge key={r.id} variant="outline" size="sm" style={{ borderColor: r.color, color: r.color }}>
                      {r.name}
                    </Badge>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <Skeleton className="size-12 rounded-full" />
              <div className="grid gap-2">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-4 w-56" />
              </div>
            </div>
          )}
        </SheetHeader>

        <div className="grid flex-1 content-start gap-7 overflow-y-auto p-5 scrollbar-thin">
          {isLoading ? (
            <div className="grid gap-3">
              <Skeleton className="h-28" />
              <Skeleton className="h-40" />
            </div>
          ) : error ? (
            <ErrorState error={error} onRetry={() => refetch()} />
          ) : data ? (
            <>
              {data.status === "INVITED" && data.invitation && (
                <Alert
                  variant={data.invitation.expired ? "warning" : "info"}
                  title={data.invitation.expired ? "Invitation expired" : "Invitation pending"}
                  action={
                    canInvite && manageable ? (
                      <div className="flex gap-2">
                        <Button size="xs" variant="outline" leftIcon={<MailPlus />} loading={m.resendInvite.isPending} onClick={() => m.resendInvite.mutate(data)}>
                          Resend
                        </Button>
                        <Button
                          size="xs"
                          variant="ghost"
                          leftIcon={<XCircle />}
                          onClick={() =>
                            confirm({
                              title: `Revoke the invitation for ${data.email}?`,
                              description: "The link stops working and the pending seat is removed.",
                              confirmLabel: "Revoke invitation",
                              destructive: true,
                              onConfirm: async () => {
                                await m.revokeInvite.mutateAsync(data);
                                onClose();
                              },
                            })
                          }
                        >
                          Revoke
                        </Button>
                      </div>
                    ) : undefined
                  }
                >
                  Sent {formatDateTime(data.invitation.createdAt)}
                  {data.invitation.invitedBy ? ` by ${data.invitation.invitedBy.name}` : ""}.{" "}
                  {data.invitation.expired ? "Send a new one so they can join." : `Valid until ${formatDate(data.invitation.expiresAt)}.`}
                </Alert>
              )}

              <KeyValue
                items={[
                  { label: "Job title", value: data.jobTitle ?? <span className="text-muted-foreground">—</span> },
                  { label: "Department", value: data.department?.name ?? <span className="text-muted-foreground">None</span> },
                  { label: "Phone", value: data.phone ?? <span className="text-muted-foreground">—</span> },
                  { label: "Last sign-in", value: <TimeAgo value={data.lastLoginAt} /> },
                  { label: "Joined", value: data.joinedAt ? formatDate(data.joinedAt) : <span className="text-muted-foreground">Not yet</span> },
                  { label: "Added", value: formatDateTime(data.createdAt) },
                  {
                    label: "Security",
                    value: (
                      <span className="flex flex-wrap gap-1.5">
                        <Badge variant={data.emailVerified ? "success" : "secondary"} size="sm">
                          {data.emailVerified ? "Email verified" : "Email unverified"}
                        </Badge>
                        <Badge variant={data.mfaEnabled ? "success" : "secondary"} size="sm">
                          {data.mfaEnabled ? "2FA on" : "2FA off"}
                        </Badge>
                      </span>
                    ),
                  },
                ]}
              />

              <Section title="Role" icon={<ShieldCheck />}>
                {canRole && manageable && !isSelf ? (
                  <Select value={data.role} onValueChange={(v) => v !== data.role && changeRole(data, v as SystemRole)}>
                    <SelectTrigger aria-label="Base role">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {grantableRoles(myRole).map((r) => (
                        <SelectItem key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <p className="text-sm">
                    {data.roleName}
                    {!manageable && <span className="text-muted-foreground"> · only someone with this role or higher can change it</span>}
                  </p>
                )}
                {(canRole && manageable) || data.customRoles.length ? (
                  <div className="grid gap-1.5">
                    <p className="text-xs font-semibold text-muted-foreground">Custom roles</p>
                    {canRole && manageable ? (
                      <ListEditor
                        label="custom roles"
                        current={data.customRoles.map((r) => r.id)}
                        options={options.customRoles}
                        saving={m.setCustomRoles.isPending}
                        placeholder="Assign custom roles"
                        onSave={(roleIds) => m.setCustomRoles.mutateAsync({ id: data.id, roleIds })}
                      />
                    ) : (
                      <p className="text-sm">{data.customRoles.map((r) => r.name).join(", ")}</p>
                    )}
                  </div>
                ) : null}
              </Section>

              <Section title="Teams" icon={<Users />}>
                {canUpdate && manageable ? (
                  <ListEditor
                    label="teams"
                    current={data.teams.map((t) => t.id)}
                    options={options.teams}
                    saving={m.setTeams.isPending}
                    placeholder="Add to teams"
                    onSave={(teamIds) => m.setTeams.mutateAsync({ id: data.id, teamIds })}
                  />
                ) : data.teams.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {data.teams.map((t) => (
                      <Badge key={t.id} variant="soft" size="sm">
                        {t.name}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Not in any team.</p>
                )}
              </Section>

              {data.workspaces.length > 0 && (
                <Section title="Workspaces" icon={<Users />}>
                  <ul className="grid gap-1.5">
                    {data.workspaces.map((w) => (
                      <li key={w.id} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
                        <span className="font-medium">{w.name}</span>
                        <Badge variant="secondary" size="sm">
                          {w.role.charAt(0) + w.role.slice(1).toLowerCase()}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}

              {data.status === "ACTIVE" && (
                <Section title="Permissions" icon={<KeyRound />}>
                  <p className="text-sm text-muted-foreground">
                    {data.effectivePermissions.length} effective permissions from the base role
                    {data.customRoles.length ? ", custom roles" : ""}
                    {data.permissionOverrides.allow.length || data.permissionOverrides.deny.length ? " and personal overrides" : ""}.
                  </p>
                  {(data.permissionOverrides.allow.length > 0 || data.permissionOverrides.deny.length > 0) && (
                    <div className="flex flex-wrap gap-1.5">
                      {data.permissionOverrides.allow.map((p) => (
                        <Badge key={`a-${p}`} variant="success" size="sm">
                          + {p}
                        </Badge>
                      ))}
                      {data.permissionOverrides.deny.map((p) => (
                        <Badge key={`d-${p}`} variant="destructive" size="sm">
                          − {p}
                        </Badge>
                      ))}
                    </div>
                  )}
                </Section>
              )}

              {manageable && !isSelf && (
                <div className="flex flex-wrap gap-2 border-t border-border pt-5">
                  {canUpdate && (
                    <Button variant="outline" size="sm" leftIcon={<Pencil />} onClick={() => onEdit(data)}>
                      Edit profile
                    </Button>
                  )}
                  {canUpdate && data.status === "ACTIVE" && (
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<KeyRound />}
                      onClick={() =>
                        confirm({
                          title: `Send ${data.name} a password reset link?`,
                          description: "They receive a single-use link by email. Their current password keeps working until they change it.",
                          confirmLabel: "Send link",
                          onConfirm: () => m.passwordReset.mutateAsync(data),
                        })
                      }
                    >
                      Reset password
                    </Button>
                  )}
                  {canUpdate && data.status === "ACTIVE" && (
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<UserX />}
                      onClick={() =>
                        confirm({
                          title: `Deactivate ${data.name}?`,
                          description: `They keep their seat but can no longer access ${organization.name}. You can reactivate them at any time.`,
                          confirmLabel: "Deactivate",
                          destructive: true,
                          onConfirm: () => m.deactivate.mutateAsync(data),
                        })
                      }
                    >
                      Deactivate
                    </Button>
                  )}
                  {canUpdate && data.status === "DEACTIVATED" && (
                    <Button variant="success" size="sm" leftIcon={<UserCheck />} loading={m.reactivate.isPending} onClick={() => m.reactivate.mutate(data)}>
                      Reactivate
                    </Button>
                  )}
                  {canRemove && data.status !== "INVITED" && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      leftIcon={<Trash2 />}
                      onClick={() =>
                        confirm({
                          title: `Remove ${data.name} from ${organization.name}?`,
                          description: "They lose access, and their team, role and workspace assignments here are removed. Their account itself is kept.",
                          confirmLabel: "Remove user",
                          destructive: true,
                          typeToConfirm: data.email,
                          onConfirm: async () => {
                            await m.remove.mutateAsync(data);
                            onClose();
                          },
                        })
                      }
                    >
                      Remove
                    </Button>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
