import { Badge } from "@wavenexa/ui";
import { useNeutralTone } from "@/shared";
import { ROLE_BADGE } from "@/features/organization/users/models/constants/roles";
import type { Member } from "@/features/organization/users/models/types";

/** A member's base role and custom roles (the first `max`, then "+n"). */
export function RoleBadges({ member, max = Infinity }: { member: Pick<Member, "role" | "roleName" | "customRoles">; max?: number }) {
  const neutral = useNeutralTone();
  const hidden = member.customRoles.length - max;
  return (
    <>
      <Badge variant={neutral ? "secondary" : ROLE_BADGE[member.role]} size="sm">
        {member.roleName}
      </Badge>
      {member.customRoles.slice(0, max).map((r) => (
        <Badge key={r.id} variant="outline" size="sm" style={neutral ? undefined : { borderColor: r.color, color: r.color }}>
          {r.name}
        </Badge>
      ))}
      {hidden > 0 && <span className="text-xs text-muted-foreground">+{hidden}</span>}
    </>
  );
}
