import * as React from "react";
import {
  Button,
  Input,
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
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@wavenexa/ui";
import { Plus, Trash2, UserPlus, X } from "lucide-react";
import { ErrorState, FormBuilder, KeyValue, MemberMultiPicker, StatusBadge, TimeAgo, UserCell, formatDateTime, useAppRole, useCan, useConfirm, type FieldConfig } from "@/shared";
import { useReferenceOptions } from "@/features/organization/services/hooks/use-reference-options";
import { useWorkspace, useWorkspaceMembers, useWorkspaceMutations } from "@/features/organization/workspaces/services/api";
import { PREFERENCE_KEY, workspaceSettingsSchema, type WorkspaceSettingsInput } from "@/features/organization/workspaces/models/schemas";
import { WORKSPACE_ROLE_LABELS, type PreferenceValue, type WorkspaceDetail, type WorkspaceRole } from "@/features/organization/workspaces/models/types";
import { WorkspaceGlyph } from "./workspace-glyph";

const ROLES: WorkspaceRole[] = ["ADMIN", "MEMBER", "VIEWER"];

function RoleSelect({ value, onChange, disabled, label }: { value: WorkspaceRole; onChange: (r: WorkspaceRole) => void; disabled?: boolean; label: string }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as WorkspaceRole)} disabled={disabled}>
      <SelectTrigger size="sm" className="w-28" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {ROLES.map((r) => (
          <SelectItem key={r} value={r}>
            {WORKSPACE_ROLE_LABELS[r]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function MembersTab({ workspace }: { workspace: WorkspaceDetail }) {
  const { data, isLoading, error, refetch } = useWorkspaceMembers(workspace.id);
  const m = useWorkspaceMutations();
  const confirm = useConfirm();
  const canEdit = useCan("workspace:update");
  const [adding, setAdding] = React.useState<string[]>([]);
  const [role, setRole] = React.useState<WorkspaceRole>("MEMBER");

  if (isLoading) return <Skeleton className="h-40" />;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  const members = data?.members ?? [];

  return (
    <div className="grid gap-4">
      {canEdit && (
        <div className="grid gap-2 rounded-xl border border-border bg-muted/30 p-3">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <UserPlus className="size-4 text-muted-foreground" aria-hidden /> Add people
          </p>
          <MemberMultiPicker value={adding} onChange={setAdding} placeholder="Choose organization members" />
          <div className="flex items-center justify-end gap-2">
            <RoleSelect value={role} onChange={setRole} label="Role for new members" />
            <Button
              size="sm"
              leftIcon={<Plus />}
              disabled={adding.length === 0}
              loading={m.addMembers.isPending}
              onClick={() => m.addMembers.mutate({ id: workspace.id, userIds: adding, role }, { onSuccess: () => setAdding([]) })}
            >
              Add
            </Button>
          </div>
        </div>
      )}
      {members.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No one is in this workspace yet.</p>
      ) : (
        <ul className="grid gap-2" aria-label="Workspace members">
          {members.map((mem) => (
            <li key={mem.user.id} className="flex items-center gap-3 rounded-xl border border-border px-3 py-2">
              <UserCell user={mem.user} subtitle={<>Added <TimeAgo value={mem.addedAt} /></>} className="flex-1" />
              {canEdit ? (
                <>
                  <RoleSelect value={mem.role} label={`Workspace role for ${mem.user.name}`} onChange={(r) => r !== mem.role && m.updateMember.mutate({ id: workspace.id, userId: mem.user.id, role: r })} />
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove ${mem.user.name}`}
                    onClick={() =>
                      confirm({
                        title: `Remove ${mem.user.name} from ${workspace.name}?`,
                        description: "They stay in the organization; only their access to this workspace is removed.",
                        confirmLabel: "Remove",
                        destructive: true,
                        onConfirm: () => m.removeMember.mutateAsync({ id: workspace.id, member: mem }),
                      })
                    }
                  >
                    <Trash2 />
                  </Button>
                </>
              ) : (
                <span className="text-xs font-semibold text-muted-foreground">{WORKSPACE_ROLE_LABELS[mem.role]}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const toValue = (raw: string): PreferenceValue => {
  const t = raw.trim();
  if (t === "true") return true;
  if (t === "false") return false;
  if (t !== "" && /^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  return raw;
};

/** Free-form preference editor: typed key / value rows (true/false and numbers are stored as such). */
function PreferencesEditor({ workspace, disabled }: { workspace: WorkspaceDetail; disabled: boolean }) {
  const m = useWorkspaceMutations();
  const initial = React.useMemo(() => Object.entries(workspace.settings.preferences).map(([k, v]) => ({ key: k, value: String(v) })), [workspace.settings.preferences]);
  const [rows, setRows] = React.useState(initial);
  React.useEffect(() => setRows(initial), [initial]);

  const keys = rows.map((r) => r.key.trim());
  const invalid = rows.some((r) => !PREFERENCE_KEY.test(r.key.trim()) || r.value.length > 500) || new Set(keys).size !== keys.length;
  const dirty = JSON.stringify(rows) !== JSON.stringify(initial);

  const save = () => {
    const next = Object.fromEntries(rows.map((r) => [r.key.trim(), toValue(r.value)]));
    const removed = Object.keys(workspace.settings.preferences).filter((k) => !(k in next));
    m.updateSettings.mutate({ id: workspace.id, body: { preferences: { ...next, ...Object.fromEntries(removed.map((k) => [k, null])) } } });
  };

  return (
    <div className="grid gap-3">
      <div>
        <p className="text-sm font-semibold">Custom preferences</p>
        <p className="text-xs text-muted-foreground">Feature toggles and UI defaults that apps in this workspace read. Up to 50 keys; values true / false and numbers are stored as such.</p>
      </div>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">No custom preferences.</p>}
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input
            size="sm"
            aria-label={`Preference ${i + 1} key`}
            placeholder="defaultView"
            value={r.key}
            disabled={disabled}
            aria-invalid={!PREFERENCE_KEY.test(r.key.trim()) || keys.indexOf(r.key.trim()) !== i || undefined}
            onChange={(e) => setRows((s) => s.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))}
            className="font-mono"
          />
          <Input
            size="sm"
            aria-label={`Preference ${i + 1} value`}
            placeholder="board"
            value={r.value}
            disabled={disabled}
            onChange={(e) => setRows((s) => s.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}
          />
          {!disabled && (
            <Button variant="ghost" size="icon-sm" aria-label={`Remove preference ${r.key || i + 1}`} onClick={() => setRows((s) => s.filter((_, j) => j !== i))}>
              <X />
            </Button>
          )}
        </div>
      ))}
      {!disabled && (
        <div className="flex items-center justify-between gap-2">
          <Button variant="outline" size="sm" leftIcon={<Plus />} disabled={rows.length >= 50} onClick={() => setRows((s) => [...s, { key: "", value: "" }])}>
            Add preference
          </Button>
          {dirty && (
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => setRows(initial)}>
                Reset
              </Button>
              <Button size="sm" disabled={invalid} loading={m.updateSettings.isPending} onClick={save}>
                Save preferences
              </Button>
            </div>
          )}
        </div>
      )}
      {invalid && <p className="text-xs text-destructive">Keys start with a letter, use letters, digits, _ . - and must be unique.</p>}
    </div>
  );
}

function PreferencesTab({ workspace }: { workspace: WorkspaceDetail }) {
  const m = useWorkspaceMutations();
  const ref = useReferenceOptions();
  const canEdit = useCan("workspace:update");
  const s = workspace.settings;
  const fields: FieldConfig<WorkspaceSettingsInput>[] = [
    { name: "timezone", label: "Time zone", type: "combobox", options: ref.timezones, placeholder: "Use the organization's", disabled: !canEdit, wide: true },
    { name: "defaultLanguage", label: "Default language", type: "combobox", options: ref.languages, placeholder: "Use the organization's", disabled: !canEdit, wide: true },
    { name: "color", label: "Colour", type: "color", disabled: !canEdit },
    { name: "icon", label: "Icon", type: "text", placeholder: "Emoji or short label", disabled: !canEdit },
    { name: "allowMemberInvites", label: "Members can invite others", type: "switch", description: "Lets workspace members bring colleagues into this workspace.", disabled: !canEdit, wide: true },
  ];
  return (
    <div className="grid gap-6">
      <FormBuilder
        id="workspace-settings"
        schema={workspaceSettingsSchema}
        columns={2}
        resetKey={s.updatedAt ?? workspace.id}
        defaultValues={{ timezone: s.timezone, defaultLanguage: s.defaultLanguage, color: s.color, icon: s.icon ?? "", allowMemberInvites: s.allowMemberInvites }}
        fields={fields}
        hideFooter={!canEdit}
        submitLabel="Save settings"
        onSubmit={(values) => m.updateSettings.mutateAsync({ id: workspace.id, body: values })}
      />
      <div className="border-t border-border pt-5">
        <PreferencesEditor workspace={workspace} disabled={!canEdit} />
      </div>
    </div>
  );
}

/** Workspace drawer (`?id=`): overview, members and preferences. */
export function WorkspaceDetailSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data, isLoading, error, refetch } = useWorkspace(id);
  const role = useAppRole();
  const [tab, setTab] = React.useState("members");
  React.useEffect(() => setTab("members"), [id]);
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-xl">
        <SheetHeader className="border-b border-border">
          {data ? (
            <div className="flex items-center gap-3">
              <WorkspaceGlyph workspace={data} size="lg" neutral={role !== "SUPER_ADMIN"} />
              <div className="min-w-0">
                <SheetTitle className="truncate">{data.name}</SheetTitle>
                <SheetDescription className="truncate">{data.description || `/${data.slug}`}</SheetDescription>
              </div>
            </div>
          ) : (
            <>
              <SheetTitle>Workspace</SheetTitle>
              <SheetDescription className="sr-only">Workspace details</SheetDescription>
            </>
          )}
        </SheetHeader>
        <div className="flex-1 overflow-y-auto p-5 scrollbar-thin">
          {isLoading ? (
            <div className="grid gap-3">
              <Skeleton className="h-20" />
              <Skeleton className="h-48" />
            </div>
          ) : error ? (
            <ErrorState error={error} onRetry={() => refetch()} />
          ) : data ? (
            <div className="grid gap-6">
              <KeyValue
                items={[
                  { label: "Status", value: <StatusBadge status={data.status} /> },
                  { label: "Slug", value: <span className="font-mono text-xs">{data.slug}</span> },
                  { label: "Members", value: data.memberCount },
                  { label: "Created", value: formatDateTime(data.createdAt) },
                  ...(data.archivedAt ? [{ label: "Archived", value: formatDateTime(data.archivedAt) }] : []),
                ]}
              />
              <Tabs value={tab} onValueChange={setTab} variant="underline">
                <TabsList>
                  <TabsTrigger value="members">Members</TabsTrigger>
                  <TabsTrigger value="preferences">Preferences</TabsTrigger>
                </TabsList>
                <TabsContent value="members" className="pt-4">
                  <MembersTab workspace={data} />
                </TabsContent>
                <TabsContent value="preferences" className="pt-4">
                  <PreferencesTab workspace={data} />
                </TabsContent>
              </Tabs>
            </div>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
