import { Badge, DropdownMenuItem } from "@wavenexa/ui";
import { Ban, Power } from "lucide-react";
import { useConfirm } from "@/shared/views/components/confirm-dialog";
import { useIsOwner, useSetEnabled, type SwitchableKind } from "@/features/voice-platform/sectors/services/api";

const EFFECT: Record<SwitchableKind, string> = {
  agents: "It stops answering on every channel right away and can't be published until you enable it again. Nothing is deleted.",
  profiles: "Agents using this voice can't speak with it until you enable it again. Nothing is deleted.",
  clones: "This cloned voice can't be used until you enable it again. Nothing is deleted.",
  knowledge: "Agents stop answering from this source until you enable it again. Nothing is deleted.",
};

export function DisabledBadge({ enabled }: { enabled?: boolean }) {
  if (enabled !== false) return null;
  return (
    <Badge variant="destructive" size="sm" className="gap-1">
      <Ban aria-hidden /> Disabled by owner
    </Badge>
  );
}

/** Confirms before disabling; enabling is immediate. */
export function useToggleEnabled(kind: SwitchableKind) {
  const confirm = useConfirm();
  const m = useSetEnabled(kind);
  const toggle = (item: { id: string; name: string; enabled?: boolean }) => {
    const { id, name } = item;
    if (item.enabled === false) return m.mutate({ id, name, enabled: true });
    confirm({
      title: `Disable ${name}?`,
      description: EFFECT[kind],
      confirmLabel: "Disable",
      destructive: true,
      onConfirm: () => m.mutateAsync({ id, name, enabled: false }),
    });
  };
  return { toggle, pending: m.isPending };
}

/** The owner's Enable / Disable entry of a card menu. Renders nothing for everyone else. */
export function EnabledMenuItem({ kind, item }: { kind: SwitchableKind; item: { id: string; name: string; enabled?: boolean } }) {
  const isOwner = useIsOwner();
  const { toggle, pending } = useToggleEnabled(kind);
  if (!isOwner) return null;
  return (
    <DropdownMenuItem onSelect={() => toggle(item)} disabled={pending}>
      <Power /> {item.enabled === false ? "Enable" : "Disable"}
    </DropdownMenuItem>
  );
}
