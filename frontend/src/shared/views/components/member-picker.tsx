import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useOrg } from "@/shared/services/hooks/use-organization";
import { useDebouncedValue } from "@/shared/services/hooks/use-debounced-value";
import { qk } from "@/shared/services/api";
import type { UserSummary } from "@/shared/models/types";
import { ComboBox, MultiSelect, type PickerOption } from "./pickers";

const toOption = (u: UserSummary): PickerOption => ({ value: u.id, label: u.name, description: u.email, avatar: { name: u.name, src: u.avatarUrl } });

/**
 * Active members of the current organization, searched server-side
 * (GET /organizations/:id/users/lookup). `ids` resolves labels for values already selected.
 */
export function useMemberOptions(selectedIds: string[]) {
  const { organizationId, api } = useOrg();
  const [search, setSearch] = React.useState("");
  const q = useDebouncedValue(search, 250);
  const results = useQuery({
    queryKey: qk(organizationId, "users", "lookup", q),
    queryFn: ({ signal }) => api.get<{ users: UserSummary[] }>("/users/lookup", { search: q || undefined }, { signal }),
    staleTime: 30_000,
  });
  const missing = selectedIds.filter((id) => !results.data?.users.some((u) => u.id === id));
  const selected = useQuery({
    queryKey: qk(organizationId, "users", "lookup-ids", [...missing].sort().join(",")),
    queryFn: () => api.get<{ users: UserSummary[] }>("/users/lookup", { ids: missing.join(",") }),
    enabled: missing.length > 0,
    staleTime: 60_000,
  });
  const options = React.useMemo(() => {
    const map = new Map<string, PickerOption>();
    for (const u of [...(selected.data?.users ?? []), ...(results.data?.users ?? [])]) map.set(u.id, toOption(u));
    return [...map.values()];
  }, [results.data, selected.data]);
  return { options, setSearch, loading: results.isLoading };
}

type PickerA11y = { id?: string; disabled?: boolean; "aria-invalid"?: boolean; "aria-describedby"?: string };

export function MemberPicker({ value, onChange, placeholder = "Select a member", ...rest }: PickerA11y & { value: string | null | undefined; onChange: (v: string | null) => void; placeholder?: string }) {
  const { options, setSearch, loading } = useMemberOptions(value ? [value] : []);
  return <ComboBox {...rest} value={value} onChange={onChange} options={options} onSearch={setSearch} loading={loading} placeholder={placeholder} searchPlaceholder="Search people…" emptyText="No members found" />;
}

export function MemberMultiPicker({ value, onChange, placeholder = "Add members", ...rest }: PickerA11y & { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const { options, setSearch, loading } = useMemberOptions(value);
  return <MultiSelect {...rest} value={value} onChange={onChange} options={options} onSearch={setSearch} loading={loading} placeholder={placeholder} searchPlaceholder="Search people…" emptyText="No members found" />;
}
